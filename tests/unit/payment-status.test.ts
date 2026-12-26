import { describe, expect, it } from 'vitest'
import { derivePaymentStatus, outstandingBalance } from '../../shared/utils/payments'

describe('payment status', () => {
  it.each([
    [5000, 0, 0, 'unpaid', 5000],
    [5000, 2000, 0, 'partially_paid', 3000],
    [5000, 5000, 0, 'paid', 0],
    [5000, 5000, 1000, 'partially_paid', 1000],
    [5000, 5000, 5000, 'refunded', 5000],
    [5000, 7000, 0, 'paid', 0],
    [0, 0, 0, 'paid', 0]
  ] as const)('amount %i, paid %i, refunded %i -> %s with %i outstanding', (amount, paid, refunded, status, outstanding) => {
    expect(derivePaymentStatus(amount, { paid, refunded })).toBe(status)
    expect(outstandingBalance(amount, { paid, refunded })).toBe(outstanding)
  })
})
