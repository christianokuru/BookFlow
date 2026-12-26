import type { PaymentMethod } from '#shared/utils/constants'

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  pos: 'POS terminal',
  card: 'Card',
  other: 'Other'
}
