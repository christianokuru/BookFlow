import type { PaymentStatus } from './constants'

export interface PaymentTotals { paid: number, refunded: number }

export const outstandingBalance = (amount: number, { paid, refunded }: PaymentTotals) =>
  Math.max(0, amount - (paid - refunded))

/** A flat fee would eat most of a small payment, so it never exceeds this share of it. */
export const MAX_ONLINE_FEE_PERCENT = 5

/** What BookFlow keeps from a customer's online payment. */
export const onlinePaymentFee = (amountMinor: number, flatFeeMinor: number) =>
  Math.min(flatFeeMinor, Math.floor(amountMinor * MAX_ONLINE_FEE_PERCENT / 100))

/** Status is always derived from the transaction ledger; it is never accepted from a client. */
export function derivePaymentStatus(amount: number, { paid, refunded }: PaymentTotals): PaymentStatus {
  const net = paid - refunded
  if (paid > 0 && net <= 0) return 'refunded'
  if (net >= amount && (amount > 0 ? paid > 0 : true)) return 'paid'
  return net > 0 ? 'partially_paid' : 'unpaid'
}
