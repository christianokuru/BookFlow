import { eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { Tx } from '../../db/client'
import { plans, subscriptionInvoices, subscriptions } from '../../db/schema'
import { notFound } from '../../lib/errors'

interface PlanPurchase { businessId: string, planId: string, amountMinor: number, currency: string, reference: string }

/**
 * Starts one paid month and writes its invoice. Paying again for the same plan adds a month to the
 * end. Changing plan starts now, and time left on the old plan becomes time of equal value on the new.
 */
export async function activatePlan(tx: Tx, { businessId, planId, ...invoice }: PlanPurchase, now = new Date()): Promise<void> {
  const [current] = await tx.select().from(subscriptions).where(eq(subscriptions.businessId, businessId)).for('update')
  if (!current) throw notFound('Subscription')
  const paidUntil = current.currentPeriodEnd && current.currentPeriodEnd > now ? current.currentPeriodEnd : null
  const isRenewal = !!paidUntil && current.planId === planId

  const periodStart = isRenewal ? paidUntil : now
  const creditMs = paidUntil && !isRenewal ? (paidUntil.getTime() - now.getTime()) * await priceRatio(tx, current.planId, planId) : 0
  const month = DateTime.fromJSDate(periodStart, { zone: 'utc' }).plus({ months: 1 })
  const periodEnd = new Date(month.toMillis() + Math.round(creditMs))

  await tx.update(subscriptions).set({
    planId, status: 'active', currentPeriodStart: isRenewal ? current.currentPeriodStart : now, currentPeriodEnd: periodEnd,
    requestedPlanId: null, requestedAt: null
  }).where(eq(subscriptions.businessId, businessId))
  await tx.insert(subscriptionInvoices).values({ businessId, planId, ...invoice, status: 'paid', periodStart, periodEnd })
}

async function priceRatio(tx: Tx, fromPlan: string, toPlan: string): Promise<number> {
  const prices = new Map((await tx.select({ id: plans.id, price: plans.priceMinor }).from(plans)).map(({ id, price }) => [id, price]))
  const to = prices.get(toPlan) ?? 0
  return to > 0 ? (prices.get(fromPlan) ?? 0) / to : 0
}
