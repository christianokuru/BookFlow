import { eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { Tx } from '../../db/client'
import { plans, subscriptionInvoices, subscriptions } from '../../db/schema'
import { notFound } from '../../lib/errors'

interface PlanPurchase { businessId: string, planId: string, amountMinor: number, currency: string, reference: string | null, months?: number }

/**
 * Starts a paid month, or several, and writes the invoice. A gift (amount 0) has none. Paying again for
 * the same plan adds the time to the end. Changing plan starts now, and time left on the old plan becomes time of equal value on the new.
 */
export async function activatePlan(tx: Tx, { businessId, planId, months = 1, ...invoice }: PlanPurchase, now = new Date()): Promise<Date> {
  const [current] = await tx.select().from(subscriptions).where(eq(subscriptions.businessId, businessId)).for('update')
  if (!current) throw notFound('Subscription')
  const paidUntil = current.currentPeriodEnd && current.currentPeriodEnd > now ? current.currentPeriodEnd : null
  const isRenewal = !!paidUntil && current.planId === planId

  const periodStart = isRenewal ? paidUntil : now
  const creditMs = paidUntil && !isRenewal ? (paidUntil.getTime() - now.getTime()) * await priceRatio(tx, current.planId, planId) : 0
  const paidFor = DateTime.fromJSDate(periodStart, { zone: 'utc' }).plus({ months })
  const periodEnd = new Date(paidFor.toMillis() + Math.round(creditMs))

  await tx.update(subscriptions).set({
    planId, status: 'active', currentPeriodStart: isRenewal ? current.currentPeriodStart : now, currentPeriodEnd: periodEnd,
    requestedPlanId: null, requestedAt: null
  }).where(eq(subscriptions.businessId, businessId))
  if (invoice.amountMinor) await tx.insert(subscriptionInvoices).values({ businessId, planId, ...invoice, status: 'paid', periodStart, periodEnd })
  return periodEnd
}

async function priceRatio(tx: Tx, fromPlan: string, toPlan: string): Promise<number> {
  const prices = new Map((await tx.select({ id: plans.id, price: plans.priceMinor }).from(plans)).map(({ id, price }) => [id, price]))
  const to = prices.get(toPlan) ?? 0
  return to > 0 ? (prices.get(fromPlan) ?? 0) / to : 0
}
