import { z } from 'zod'
import { MANUAL_PAYMENT_METHODS, PAYMENT_STATUSES, PLAN_IDS } from '../utils/constants'
import { instant, localDate, moneyMinor, optionalText, pagination, uuid } from './common'

const amount = moneyMinor.min(1, 'Enter an amount above zero.')
const base = {
  amountMinor: amount,
  method: z.enum(MANUAL_PAYMENT_METHODS),
  reference: optionalText(100),
  note: optionalText(300),
  occurredAt: instant.optional(),
  idempotencyKey: uuid
}
export const recordPaymentInput = z.object(base)
export const recordRefundInput = z.object(base)
export const paymentListQuery = pagination.extend({
  status: z.enum(PAYMENT_STATUSES).optional(),
  from: localDate.optional(),
  to: localDate.optional(),
  search: z.string().trim().max(100).optional()
})
export const changePlanInput = z.object({ planId: z.enum(PLAN_IDS) })
export const planCheckoutInput = changePlanInput.extend({ months: z.literal([1, 12]).default(1) })

/** The customer says which of the two; the server knows how much that is. */
export const payBookingInput = z.object({ pay: z.enum(['deposit', 'balance']) })
export const bankAccountInput = z.object({
  bankCode: z.string().trim().regex(/^[0-9A-Za-z]{2,12}$/, 'Choose your bank.'),
  accountNumber: z.string().trim().regex(/^\d{10}$/, 'Enter the 10-digit account number.')
})

export const analyticsQuery = z.object({
  range: z.enum(['today', 'last_7_days', 'last_30_days', 'this_month', 'custom']).default('last_30_days'),
  from: localDate.optional(),
  to: localDate.optional()
}).superRefine((v, issue) => {
  if (v.range !== 'custom') return
  if (!v.from || !v.to) return issue.addIssue({ code: 'custom', path: ['from'], message: 'Choose a start and end date.' })
  const days = (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000
  if (days < 0 || days > 366) issue.addIssue({ code: 'custom', path: ['to'], message: 'Choose a range of up to one year.' })
})
