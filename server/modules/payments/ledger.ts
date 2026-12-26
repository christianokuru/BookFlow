import { and, eq, sql } from 'drizzle-orm'
import { derivePaymentStatus } from '../../../shared/utils/payments'
import type { Tx } from '../../db/client'
import { payments, paymentTransactions } from '../../db/schema'
import { notFound } from '../../lib/errors'

/** Every ledger write takes this lock first, so balance checks cannot race. */
export async function lockPayment(tx: Tx, businessId: string, paymentId: string) {
  const [payment] = await tx
    .select()
    .from(payments)
    .where(and(eq(payments.businessId, businessId), eq(payments.id, paymentId)))
    .for('update')
  if (!payment) throw notFound('Payment')
  return payment
}

/** Rebuilds the totals and status on `payments` from succeeded ledger entries. */
export async function refreshPaymentTotals(tx: Tx, payment: { id: string, amountMinor: number }): Promise<void> {
  const sumOf = (kind: 'payment' | 'refund') =>
    sql`COALESCE(SUM(${paymentTransactions.amountMinor}) FILTER (WHERE ${paymentTransactions.kind} = ${kind}), 0)`.mapWith(Number)
  const [totals] = await tx
    .select({ paid: sumOf('payment'), refunded: sumOf('refund') })
    .from(paymentTransactions)
    .where(and(eq(paymentTransactions.paymentId, payment.id), eq(paymentTransactions.status, 'succeeded')))
  const { paid, refunded } = totals!
  await tx
    .update(payments)
    .set({ paidMinor: paid, refundedMinor: refunded, status: derivePaymentStatus(payment.amountMinor, { paid, refunded }) })
    .where(eq(payments.id, payment.id))
}
