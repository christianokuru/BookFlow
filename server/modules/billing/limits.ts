import { and, count, eq, isNull, sql } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { bookings, businesses, plans, services, staffMembers, subscriptions } from '../../db/schema'
import { AppError, notFound } from '../../lib/errors'

export type LimitKind = 'bookings' | 'services' | 'staff'
type Plan = typeof plans.$inferSelect

/** The same rule for a query that already has the `subscriptions` row. */
export const activePlanId = sql<string>`CASE WHEN ${subscriptions.currentPeriodEnd} IS NULL OR ${subscriptions.currentPeriodEnd} > now() THEN ${subscriptions.planId} ELSE 'free' END`

/** Start of the month that counts for the booking limit, for a query that has the `businesses` row. */
export const monthStart = sql`date_trunc('month', now() AT TIME ZONE ${businesses.timezone}) AT TIME ZONE ${businesses.timezone}`

/** The plan whose limits apply right now: a paid plan whose period has passed falls back to free. */
export async function getEffectivePlan(db: Executor, businessId: string): Promise<Plan> {
  const current = sql`(SELECT ${activePlanId} FROM ${subscriptions} WHERE ${subscriptions.businessId} = ${businessId})`
  const [plan] = await db.select().from(plans).where(eq(plans.id, sql`COALESCE(${current}, 'free')`))
  if (!plan) throw new Error('The free plan is missing: run the database migrations.')
  return plan
}

const COUNTERS: Record<LimitKind, (db: Executor, businessId: string) => PromiseLike<{ value: number }[]>> = {
  // Every booking created this month counts, cancelled ones included; otherwise cancelling
  // and rebooking would bypass the limit.
  bookings: (db, businessId) => db
    .select({ value: count() })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .where(and(
      eq(bookings.businessId, businessId),
      sql`${bookings.createdAt} >= ${monthStart}`
    )),
  services: (db, businessId) => db
    .select({ value: count() })
    .from(services)
    .where(and(eq(services.businessId, businessId), isNull(services.deletedAt))),
  // Staff with past bookings can only be deactivated, so inactive calendars do not use up a seat.
  staff: (db, businessId) => db
    .select({ value: count() })
    .from(staffMembers)
    .where(and(eq(staffMembers.businessId, businessId), eq(staffMembers.isActive, true)))
}

export async function countUsage(db: Executor, businessId: string, kind: LimitKind): Promise<number> {
  const [row] = await COUNTERS[kind](db, businessId)
  return row?.value ?? 0
}

const LIMITS: Record<LimitKind, { max: (plan: Plan) => number | null, describe: (max: number) => string }> = {
  bookings: { max: plan => plan.maxBookingsPerMonth, describe: max => `${max} bookings a month` },
  services: { max: plan => plan.maxServices, describe: max => `${max} ${max === 1 ? 'service' : 'services'}` },
  staff: { max: plan => plan.maxStaff, describe: max => `${max} active staff ${max === 1 ? 'calendar' : 'calendars'}` }
}

/**
 * Call inside the transaction that adds the row, before inserting it. Locking the subscription
 * serialises concurrent additions for the tenant, so two requests cannot both take the last place.
 */
export async function assertWithinLimit(tx: Executor, businessId: string, kind: LimitKind): Promise<void> {
  const [locked] = await tx
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.businessId, businessId))
    .for('update')
  if (!locked) throw notFound('Subscription')

  const plan = await getEffectivePlan(tx, businessId)
  const { max: maxOf, describe } = LIMITS[kind]
  const max = maxOf(plan)
  if (max === null || await countUsage(tx, businessId, kind) < max) return
  throw new AppError('PLAN_LIMIT_REACHED', `The ${plan.name} plan includes ${describe(max)}. Upgrade to add more.`)
}

export async function createDefaultSubscription(tx: Executor, businessId: string): Promise<void> {
  await tx.insert(subscriptions).values({ businessId, planId: 'free' })
}
