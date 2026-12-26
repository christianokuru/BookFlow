import { describe, expect, it } from 'vitest'
import { resolveSubscription, type SubscriptionState } from '../../server/modules/billing/period'

const start = new Date('2026-03-01T00:00:00Z')
const end = new Date('2026-04-01T00:00:00Z')
const requestedAt = new Date('2026-03-10T00:00:00Z')
const paid: SubscriptionState = {
  planId: 'professional', status: 'active', currentPeriodStart: start, currentPeriodEnd: end, requestedPlanId: null, requestedAt: null
}

describe('resolveSubscription', () => {
  it('keeps the paid plan until the exact end of the period', () => {
    expect(resolveSubscription(paid, new Date(end.getTime() - 1))).toEqual(paid)
    expect(resolveSubscription(paid, end)).toMatchObject({ planId: 'free', status: 'past_due', currentPeriodEnd: end })
  })
  it('never lapses a plan without an end date', () => {
    expect(resolveSubscription({ ...paid, currentPeriodEnd: null }, new Date('2030-01-01'))).toMatchObject({ planId: 'professional', status: 'active' })
  })
  it('applies a requested move to free only once the period ends', () => {
    const leaving = { ...paid, requestedPlanId: 'free', requestedAt }
    expect(resolveSubscription(leaving, requestedAt)).toMatchObject({ planId: 'professional', requestedPlanId: 'free' })
    expect(resolveSubscription(leaving, end)).toEqual({
      planId: 'free', status: 'active', currentPeriodStart: end, currentPeriodEnd: null, requestedPlanId: null, requestedAt: null
    })
  })
  it('keeps an unpaid upgrade request after the period lapses', () => {
    expect(resolveSubscription({ ...paid, requestedPlanId: 'business', requestedAt }, end)).toMatchObject({ planId: 'free', requestedPlanId: 'business' })
  })
})
