import { randomUUID } from 'node:crypto'
import { and, desc, eq, gt, isNotNull, sql } from 'drizzle-orm'
import type { CheckoutDto } from '../../../shared/types/api'
import { VERIFICATION_FEE, type PlanId } from '../../../shared/utils/constants'
import { onlinePaymentFee, outstandingBalance } from '../../../shared/utils/payments'
import { planPrice } from '../../../shared/utils/plans'
import type { Tx } from '../../db/client'
import { bookings, checkouts, plans } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { getEffectivePlan } from '../billing/limits'
import { lockBusiness } from '../business/lock'
import { assertNotSuspended } from '../business/suspension'
import { findPayoutAccount } from '../payouts/service'
import { lockPayment } from '../payments/ledger'
import { requireGateway } from '../payments/providers'
import type { InitializeInput } from '../payments/providers/types'
import { assertCanBuyVerification } from '../verification/service'

type Draft = Pick<typeof checkouts.$inferInsert, 'businessId' | 'amountMinor' | 'currency' | 'platformFeeMinor'>
  & ({ purpose: 'booking', paymentId: string } | { purpose: 'subscription', planId: PlanId, months: number } | { purpose: 'verification' })

/** Someone who comes back within this time gets the same page, so they cannot pay for one thing twice. */
const REUSE = sql`now() - interval '30 minutes'`

export async function startBookingCheckout(
  ctx: AppContext,
  target: { businessId: string, currency: string, paymentId: string, customerEmail: string | null, pay: 'deposit' | 'balance' }
): Promise<CheckoutDto> {
  const { businessId, currency, paymentId, customerEmail, pay } = target
  const payout = await findPayoutAccount(ctx, { id: businessId, currency })
  if (!payout) throw new AppError('CONFLICT', 'This business does not take online payments. Please pay them directly.')
  if (!customerEmail) throw new AppError('CONFLICT', 'Online payment needs an email address on the booking. Please contact the business.')
  const { onlineFeeMinor } = await getEffectivePlan(ctx.db, businessId)

  return openCheckout(ctx, { customerEmail, subaccountCode: payout.subaccountCode }, async (tx) => {
    const payment = await lockPayment(tx, businessId, paymentId)
    const [booking] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, payment.bookingId))
    if (booking?.status === 'cancelled') throw new AppError('CONFLICT', 'This booking was cancelled, so it cannot take payments.')
    const outstanding = outstandingBalance(payment.amountMinor, { paid: payment.paidMinor, refunded: payment.refundedMinor })
    const depositDue = payment.depositMinor - (payment.paidMinor - payment.refundedMinor)
    const amountMinor = pay === 'deposit' ? Math.min(depositDue, outstanding) : outstanding
    if (amountMinor <= 0) throw new AppError('CONFLICT', pay === 'deposit' ? 'The deposit has already been paid.' : 'There is nothing left to pay.')
    return {
      purpose: 'booking', businessId, paymentId, amountMinor, currency: payment.currency,
      platformFeeMinor: onlinePaymentFee(amountMinor, onlineFeeMinor)
    }
  })
}

export async function startPlanCheckout(ctx: AppContext, target: { businessId: string, planId: PlanId, months?: number, email: string }): Promise<CheckoutDto> {
  const { businessId, planId, months = 1, email } = target
  const [plan] = await ctx.db.select().from(plans).where(eq(plans.id, planId))
  if (!plan) throw notFound('Plan')
  if (!plan.priceMinor) throw new AppError('VALIDATION_FAILED', `The ${plan.name} plan does not need a payment.`)
  return openCheckout(ctx, { customerEmail: email }, async () =>
    ({ purpose: 'subscription', businessId, planId, months, amountMinor: planPrice(plan.priceMinor, months), currency: plan.currency }))
}

export const startVerificationCheckout = (ctx: AppContext, target: { businessId: string, email: string }): Promise<CheckoutDto> =>
  openCheckout(ctx, { customerEmail: target.email }, async (tx) => {
    await assertCanBuyVerification(tx, ctx, target.businessId)
    return { purpose: 'verification', businessId: target.businessId, ...VERIFICATION_FEE }
  })

/**
 * The intent is stored before anyone can pay, and no transaction stays open while talking to the
 * gateway. `prepare` decides the amount from the database; the browser never sends one.
 */
async function openCheckout(
  ctx: AppContext,
  payer: { customerEmail: string, subaccountCode?: string },
  prepare: (tx: Tx) => Promise<Draft>
): Promise<CheckoutDto> {
  const gateway = requireGateway(ctx.env)
  const { reused, checkout } = await ctx.db.transaction(async (tx) => {
    const draft = await prepare(tx)
    assertNotSuspended(await lockBusiness(tx, draft.businessId))
    const [open] = await tx.select().from(checkouts).where(and(
      eq(checkouts.businessId, draft.businessId),
      eq(checkouts.purpose, draft.purpose),
      draft.purpose === 'booking' ? eq(checkouts.paymentId, draft.paymentId) : undefined,
      draft.purpose === 'subscription' ? and(eq(checkouts.planId, draft.planId), eq(checkouts.months, draft.months)) : undefined,
      eq(checkouts.provider, gateway.name),
      eq(checkouts.isTest, gateway.isTest),
      eq(checkouts.amountMinor, draft.amountMinor),
      eq(checkouts.status, 'open'),
      isNotNull(checkouts.url),
      gt(checkouts.createdAt, REUSE)
    )).orderBy(desc(checkouts.createdAt)).limit(1)
    if (open) return { reused: true, checkout: open }
    // Letters, digits and hyphens only: gateways restrict what a reference may contain.
    const [created] = await tx.insert(checkouts).values({ ...draft, provider: gateway.name, isTest: gateway.isTest, reference: `bf-${randomUUID()}` }).returning()
    return { reused: false, checkout: created! }
  })
  if (reused) return { url: checkout.url! }

  const returnUrl = `${ctx.env.appUrl}/api/checkout/return`
  const request: InitializeInput = {
    reference: checkout.reference, amountMinor: checkout.amountMinor, currency: checkout.currency, customerEmail: payer.customerEmail,
    returnUrl, cancelUrl: `${returnUrl}?reference=${checkout.reference}`,
    split: payer.subaccountCode ? { subaccountCode: payer.subaccountCode, platformFeeMinor: checkout.platformFeeMinor } : undefined
  }
  const { checkoutUrl } = await gateway.initialize(request)
  await ctx.db.update(checkouts).set({ url: checkoutUrl }).where(eq(checkouts.id, checkout.id))
  return { url: checkoutUrl }
}
