import type { PaymentStatus } from './constants'

export interface PaymentTotals { paid: number, refunded: number }

export const outstandingBalance = (amount: number, { paid, refunded }: PaymentTotals) =>
  Math.max(0, amount - (paid - refunded))

/** Status is always derived from the transaction ledger; it is never accepted from a client. */
export function derivePaymentStatus(amount: number, { paid, refunded }: PaymentTotals): PaymentStatus {
  const net = paid - refunded
  if (paid > 0 && net <= 0) return 'refunded'
  if (net >= amount && (amount > 0 ? paid > 0 : true)) return 'paid'
  return net > 0 ? 'partially_paid' : 'unpaid'
}
