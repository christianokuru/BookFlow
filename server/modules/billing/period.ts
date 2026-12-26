import type { PlanId, SubscriptionStatus } from '../../../shared/utils/constants'

export interface SubscriptionState {
  planId: string
  status: SubscriptionStatus
  currentPeriodStart: Date
  currentPeriodEnd: Date | null
  requestedPlanId: string | null
  requestedAt: Date | null
}
export type CurrentSubscription = Omit<SubscriptionState, 'planId' | 'requestedPlanId'> & { planId: PlanId, requestedPlanId: PlanId | null }

/**
 * What the stored row means at `now`. Nothing has to run at the moment a period ends:
 * - a requested move to free takes effect by itself;
 * - an unpaid renewal drops to free limits, keeping the end date so the owner can see why.
 */
export function resolveSubscription(row: SubscriptionState, now: Date): CurrentSubscription {
  const { currentPeriodStart, currentPeriodEnd, status, requestedAt } = row
  const current = {
    planId: row.planId as PlanId, status, currentPeriodStart, currentPeriodEnd, requestedPlanId: row.requestedPlanId as PlanId | null, requestedAt
  }
  if (!currentPeriodEnd || currentPeriodEnd > now) return current
  if (current.requestedPlanId === 'free') {
    return { planId: 'free', status: 'active', currentPeriodStart: currentPeriodEnd, currentPeriodEnd: null, requestedPlanId: null, requestedAt: null }
  }
  return { ...current, planId: 'free', status: 'past_due' }
}
