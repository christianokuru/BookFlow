import { asc, desc, eq } from 'drizzle-orm'
import type { PlanDto, SubscriptionDto } from '../../../shared/types/api'
import type { PlanId } from '../../../shared/utils/constants'
import type { Executor, Tx } from '../../db/client'
import { plans, subscriptionInvoices, subscriptions } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { findGateway } from '../payments/providers'
import { countUsage } from './limits'
import { resolveSubscription } from './period'

const INVOICE_HISTORY = 24

function toPlanDto({ sortOrder: _sortOrder, id, ...plan }: typeof plans.$inferSelect): PlanDto {
  return { id: id as PlanId, ...plan }
}

export async function listPlans(db: Executor): Promise<PlanDto[]> {
  return (await db.select().from(plans).orderBy(asc(plans.sortOrder))).map(toPlanDto)
}

export async function getSubscription(ctx: AppContext, businessId: string): Promise<SubscriptionDto> {
  const { db } = ctx
  const [[row], allPlans, bookingsThisMonth, services, staff, invoices] = await Promise.all([
    db.select().from(subscriptions).where(eq(subscriptions.businessId, businessId)),
    listPlans(db),
    countUsage(db, businessId, 'bookings'),
    countUsage(db, businessId, 'services'),
    countUsage(db, businessId, 'staff'),
    db
      .select()
      .from(subscriptionInvoices)
      .where(eq(subscriptionInvoices.businessId, businessId))
      .orderBy(desc(subscriptionInvoices.createdAt))
      .limit(INVOICE_HISTORY)
  ])
  if (!row) throw notFound('Subscription')
  const current = resolveSubscription(row, new Date())

  return {
    plan: allPlans.find(plan => plan.id === current.planId)!,
    status: current.status,
    currentPeriodStart: current.currentPeriodStart.toISOString(),
    currentPeriodEnd: current.currentPeriodEnd?.toISOString() ?? null,
    requestedPlanId: current.requestedPlanId,
    requestedAt: current.requestedAt?.toISOString() ?? null,
    onlineCheckout: !!findGateway(ctx.env),
    usage: { bookingsThisMonth, services, staff },
    invoices: invoices.map(invoice => ({
      id: invoice.id, planId: invoice.planId as PlanId, amountMinor: invoice.amountMinor, currency: invoice.currency,
      status: invoice.status, reference: invoice.reference, periodStart: invoice.periodStart.toISOString(),
      periodEnd: invoice.periodEnd.toISOString(), createdAt: invoice.createdAt.toISOString()
    }))
  }
}

/**
 * Stores what the owner wants; it never changes what they have. Paid plans start when an online
 * checkout is settled (activate.ts) or the operator confirms a transfer (scripts/set-plan.ts), and a move to free takes effect when
 * the paid period ends.
 */
export async function requestPlanChange(ctx: AppContext, businessId: string, planId: PlanId): Promise<SubscriptionDto> {
  await ctx.db.transaction(async (tx) => {
    const current = await lockCurrentSubscription(tx, businessId)
    if (current.planId === planId) throw new AppError('CONFLICT', 'You are already on this plan.')
    await setRequest(tx, businessId, planId)
  })
  return getSubscription(ctx, businessId)
}

export async function withdrawPlanChange(ctx: AppContext, businessId: string): Promise<SubscriptionDto> {
  await ctx.db.transaction(async (tx) => {
    await lockCurrentSubscription(tx, businessId)
    await setRequest(tx, businessId, null)
  })
  return getSubscription(ctx, businessId)
}

const setRequest = (tx: Tx, businessId: string, planId: PlanId | null) => tx
  .update(subscriptions)
  .set({ requestedPlanId: planId, requestedAt: planId ? new Date() : null })
  .where(eq(subscriptions.businessId, businessId))

async function lockCurrentSubscription(tx: Tx, businessId: string) {
  const [row] = await tx.select().from(subscriptions).where(eq(subscriptions.businessId, businessId)).for('update')
  if (!row) throw notFound('Subscription')
  const current = resolveSubscription(row, new Date())
  // A move to free that is already due must be saved before its request is replaced.
  if (row.requestedPlanId === 'free' && current.requestedPlanId === null) {
    await tx.update(subscriptions).set(current).where(eq(subscriptions.businessId, businessId))
  }
  return current
}
