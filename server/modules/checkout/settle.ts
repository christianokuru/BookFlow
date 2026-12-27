import { and, asc, eq, isNotNull, sql } from 'drizzle-orm'
import type { Tx } from '../../db/client'
import { bookings, businessSettings, checkouts, payments, paymentTransactions } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { createBookingToken } from '../../lib/crypto'
import { AppError, describeError, notFound } from '../../lib/errors'
import { activatePlan } from '../billing/activate'
import { applyStatus } from '../bookings/change'
import { dispatchEmails } from '../notifications/dispatch'
import { queueBookingEmails } from '../notifications/outbox'
import { lockPayment, refreshPaymentTotals } from '../payments/ledger'
import { findGateway } from '../payments/providers'
import type { VerifiedCharge } from '../payments/providers/types'
import { openVerification } from '../verification/service'

type Checkout = typeof checkouts.$inferSelect
export type CheckoutState = 'paid' | 'pending' | 'unpaid'

/**
 * Hands over what a verified charge paid for. Safe to call any number of times: only the first call
 * for a reference has an effect.
 *
 * Whether the money is still owed is not re-checked. It has been received, so it is recorded even if
 * the booking was cancelled or paid in cash meanwhile, and can then be refunded.
 */
export async function settleCharge(ctx: AppContext, charge: VerifiedCharge): Promise<CheckoutState> {
  const settled = await ctx.db.transaction(async (tx) => {
    const [checkout] = await tx.select().from(checkouts)
      .where(and(eq(checkouts.reference, charge.reference), eq(checkouts.provider, charge.provider))).for('update')
    if (!checkout) throw notFound('Checkout')
    if (checkout.status === 'paid') return 'already'
    if (charge.status !== 'succeeded') return null
    if (checkout.amountMinor !== charge.amountMinor || checkout.currency !== charge.currency) {
      throw new AppError('CONFLICT', 'The verified amount or currency does not match the checkout.')
    }
    const paidAt = charge.paidAt ?? new Date()
    await tx.update(checkouts).set({ status: 'paid', paidAt }).where(eq(checkouts.id, checkout.id))
    if (checkout.purpose === 'subscription') {
      const { businessId, planId, months, amountMinor, currency, reference } = checkout
      await activatePlan(tx, { businessId, planId: planId!, months, amountMinor, currency, reference })
    } else if (checkout.purpose === 'verification') {
      await openVerification(tx, checkout)
    } else {
      await creditBooking(tx, ctx, checkout, { ...charge, paidAt })
    }
    return 'now'
  })
  if (settled === 'now') ctx.defer(() => dispatchEmails(ctx))
  if (settled) return 'paid'
  return charge.status === 'pending' ? 'pending' : 'unpaid'
}

async function creditBooking(tx: Tx, ctx: AppContext, checkout: Checkout, charge: VerifiedCharge & { paidAt: Date }): Promise<void> {
  const { businessId, reference, amountMinor } = checkout
  const payment = await lockPayment(tx, businessId, checkout.paymentId!)
  await tx.insert(paymentTransactions).values({
    businessId, paymentId: payment.id, kind: 'payment', status: 'succeeded', method: charge.method, provider: charge.provider,
    amountMinor, reference, occurredAt: charge.paidAt
  })
  await refreshPaymentTotals(tx, payment)

  // The deposit was the only thing an automatically confirmed booking was waiting for.
  const [booking] = await tx.select({ status: bookings.status, autoConfirm: businessSettings.autoConfirm }).from(bookings)
    .innerJoin(businessSettings, eq(businessSettings.businessId, bookings.businessId)).where(eq(bookings.id, payment.bookingId))
    .for('update', { of: bookings })
  const held = payment.paidMinor - payment.refundedMinor + amountMinor
  if (booking?.autoConfirm && booking.status === 'pending' && held >= payment.depositMinor) {
    await applyStatus(tx, ctx, { businessId, bookingId: payment.bookingId, actor: { type: 'system' }, status: 'confirmed', reason: null, now: new Date() })
  }
  await queueBookingEmails(tx, ctx, payment.bookingId, 'paid', { actor: 'system', payment: { amountMinor, reference } })
}

/**
 * Asks the gateway what became of a checkout and settles it. Called by the webhook, when the payer
 * comes back and by the cron, whichever is first. Null when the reference is not ours, which is
 * normal: several products can share one gateway account.
 */
export async function confirmCheckout(ctx: AppContext, reference: string): Promise<CheckoutState | null> {
  const [checkout] = await ctx.db.select().from(checkouts).where(eq(checkouts.reference, reference))
  if (!checkout) return null
  if (checkout.status === 'paid') return 'paid'
  const gateway = findGateway(ctx.env)
  if (gateway?.name !== checkout.provider) return 'pending'
  return settleCharge(ctx, await gateway.verify(reference))
}

/** Where the payer belongs after the gateway, with the outcome for the page to explain. */
export async function resolveReturn(ctx: AppContext, reference: string): Promise<string> {
  const [found] = await ctx.db.select({ purpose: checkouts.purpose, bookingId: payments.bookingId })
    .from(checkouts).leftJoin(payments, eq(payments.id, checkouts.paymentId)).where(eq(checkouts.reference, reference))
  if (!found) return '/'
  const state = await confirmCheckout(ctx, reference).catch((error) => {
    // The webhook or the cron will settle it.
    console.error('[checkout] could not confirm on return:', describeError(error))
    return 'pending'
  })
  const page = found.bookingId
    ? `/booking/${createBookingToken(found.bookingId, ctx.env.bookingLinkSecret)}`
    : found.purpose === 'verification' ? '/dashboard/settings/verification' : '/dashboard/billing'
  return `${page}?payment=${state}`
}

/**
 * Catches payments whose webhook never arrived and whose payer never came back. Looks at each
 * checkout after about ten minutes, one hour and one day; each window spans two runs of the cron.
 */
export async function reconcileCheckouts(ctx: AppContext, limit = 50): Promise<{ checked: number, paid: number }> {
  const age = sql`now() - ${checkouts.createdAt}`
  const due = await ctx.db.select({ reference: checkouts.reference }).from(checkouts)
    .where(and(eq(checkouts.status, 'open'), isNotNull(checkouts.url), sql`(
      ${age} BETWEEN interval '10 minutes' AND interval '20 minutes'
      OR ${age} BETWEEN interval '60 minutes' AND interval '70 minutes'
      OR ${age} BETWEEN interval '24 hours' AND interval '24 hours 10 minutes')`))
    .orderBy(asc(checkouts.createdAt)).limit(limit)
  let paid = 0
  for (const { reference } of due) {
    try {
      if (await confirmCheckout(ctx, reference) === 'paid') paid++
    } catch (error) {
      console.error('[checkout] could not reconcile:', describeError(error))
    }
  }
  return { checked: due.length, paid }
}
