import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { outstandingBalance } from '../../../shared/utils/payments'
import { bookings, paymentTransactions } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { lockPayment, refreshPaymentTotals } from './ledger'
import type { GatewayName, VerifiedCharge } from './providers/types'

/**
 * Records the intent to charge before the customer is sent to the gateway. The stored amount and
 * payment are what a later settlement is checked against, never values echoed by the gateway.
 */
export async function openProviderTransaction(
  ctx: AppContext,
  input: { businessId: string, paymentId: string, provider: GatewayName, amountMinor: number }
): Promise<{ reference: string, currency: string }> {
  const { businessId, paymentId, provider, amountMinor } = input
  return ctx.db.transaction(async (tx) => {
    const payment = await lockPayment(tx, businessId, paymentId)
    const [booking] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, payment.bookingId))
    if (booking?.status === 'cancelled') throw new AppError('CONFLICT', 'This booking was cancelled, so it cannot take payments.')
    if (amountMinor > outstandingBalance(payment.amountMinor, { paid: payment.paidMinor, refunded: payment.refundedMinor })) {
      throw new AppError('VALIDATION_FAILED', 'This is more than the outstanding balance.')
    }
    // Letters, digits and hyphens only: gateways restrict what a reference may contain.
    const reference = `bf-${randomUUID()}`
    await tx.insert(paymentTransactions).values({
      businessId, paymentId, kind: 'payment', status: 'pending', method: 'card', provider, amountMinor, reference
    })
    return { reference, currency: payment.currency }
  })
}

/**
 * Turns a verified charge into money in the ledger. Safe to call any number of times for the same
 * reference: only the first call has an effect.
 *
 * Failed and pending charges are ignored rather than stored, because a customer may retry a declined
 * card under the same reference and settled rows are immutable. The outstanding balance is not
 * re-checked: this money has already been received, so it has to be recorded even if the booking was
 * cancelled or paid in cash meanwhile, and can then be refunded.
 */
export async function settleProviderTransaction(ctx: AppContext, charge: VerifiedCharge): Promise<'settled' | 'already_settled' | 'ignored'> {
  if (charge.status !== 'succeeded') return 'ignored'
  const isThisCharge = and(
    eq(paymentTransactions.provider, charge.provider),
    eq(paymentTransactions.kind, 'payment'),
    eq(paymentTransactions.reference, charge.reference)
  )
  return ctx.db.transaction(async (tx) => {
    const [found] = await tx
      .select({ businessId: paymentTransactions.businessId, paymentId: paymentTransactions.paymentId })
      .from(paymentTransactions)
      .where(isThisCharge)
    if (!found) throw notFound('Transaction')

    // Same lock order as every other ledger write; the status is read again once we hold it.
    const payment = await lockPayment(tx, found.businessId, found.paymentId)
    const [transaction] = await tx.select().from(paymentTransactions).where(isThisCharge)
    if (transaction!.status === 'succeeded') return 'already_settled'
    if (transaction!.amountMinor !== charge.amountMinor || payment.currency !== charge.currency) {
      throw new AppError('CONFLICT', 'The verified amount or currency does not match the payment.')
    }

    await tx
      .update(paymentTransactions)
      .set({ status: 'succeeded', occurredAt: charge.paidAt ?? new Date() })
      .where(eq(paymentTransactions.id, transaction!.id))
    await refreshPaymentTotals(tx, payment)
    return 'settled'
  })
}
