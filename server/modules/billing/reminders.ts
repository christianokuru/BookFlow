import { and, eq, isNull, sql } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { businesses, emailNotifications, memberships, plans, subscriptions, user } from '../../db/schema'

/** `ended` goes out on the day itself, once the Free limits apply. */
export type PlanReminderStage = 'soon' | 'tomorrow' | 'ended'
export interface PlanReminderPayload {
  stage: PlanReminderStage
  endsAt: string
  ownerName: string
  business: { name: string, slug: string, timezone: string }
  plan: { id: string, name: string, priceMinor: number, currency: string }
  free: { bookings: number | null, services: number | null, staff: number | null }
}

const END = subscriptions.currentPeriodEnd
const FREE = sql`(SELECT jsonb_build_object('bookings', max_bookings_per_month, 'services', max_services, 'staff', max_staff) FROM plans WHERE id = 'free')`

/**
 * Tells every owner that their plan is about to end: five days before, a day before and when it has
 * ended. The key holds the end date, so a renewed plan is announced again and nothing is sent twice.
 * Businesses that asked to move to Free, and suspended ones, are left alone.
 */
export async function queuePlanReminders(db: Executor, limit = 500): Promise<number> {
  const stage = sql`CASE WHEN ${END} <= now() THEN 'ended' WHEN ${END} <= now() + interval '1 day' THEN 'tomorrow' ELSE 'soon' END`
  const dedupeKey = sql`'plan:' || ${subscriptions.id} || ':' || floor(extract(epoch FROM ${END}))::bigint || ':' || ${stage} || ':' || ${user.id}`
  const result = await db.execute(sql`
    INSERT INTO ${emailNotifications} (business_id, template, recipient, payload, dedupe_key)
    SELECT ${businesses.id}, 'owner_plan_ending', ${user.email}, jsonb_build_object(
      'stage', ${stage}, 'endsAt', ${END}, 'ownerName', ${user.name},
      'business', jsonb_build_object('name', ${businesses.name}, 'slug', ${businesses.slug}, 'timezone', ${businesses.timezone}),
      'plan', jsonb_build_object('id', ${plans.id}, 'name', ${plans.name}, 'priceMinor', ${plans.priceMinor}, 'currency', ${plans.currency}),
      'free', ${FREE}
    ), ${dedupeKey}
    FROM ${subscriptions}
    JOIN ${plans} ON ${plans.id} = ${subscriptions.planId}
    JOIN ${businesses} ON ${businesses.id} = ${subscriptions.businessId}
    JOIN ${memberships} ON ${memberships.businessId} = ${businesses.id} AND ${memberships.role} = 'owner'
    JOIN ${user} ON ${user.id} = ${memberships.userId}
    WHERE ${plans.priceMinor} > 0
      AND ${END} > now() - interval '1 day' AND ${END} <= now() + interval '5 days'
      AND ${subscriptions.requestedPlanId} IS DISTINCT FROM 'free'
      AND ${businesses.suspendedAt} IS NULL
      AND NOT EXISTS (SELECT 1 FROM ${emailNotifications} WHERE ${emailNotifications.dedupeKey} = ${dedupeKey})
    ORDER BY ${END}
    LIMIT ${limit}
    ON CONFLICT (dedupe_key) DO NOTHING`)
  return result.rowCount ?? 0
}

/** Why a queued reminder must not be sent any more, or null when it still holds. */
export async function outdatedPlanReminder(db: Executor, businessId: string, { stage, endsAt }: PlanReminderPayload): Promise<string | null> {
  const [current] = await db.select({ end: END, requested: subscriptions.requestedPlanId }).from(subscriptions)
    .innerJoin(businesses, and(eq(businesses.id, subscriptions.businessId), isNull(businesses.suspendedAt)))
    .where(eq(subscriptions.businessId, businessId))
  if (!current) return 'The business is suspended'
  if (current.requested === 'free') return 'The business chose to move to Free'
  if (current.end?.getTime() !== Date.parse(endsAt)) return 'The plan was renewed or changed before this was sent'
  if (stage !== 'ended' && current.end.getTime() <= Date.now()) return 'The plan ended before this was sent'
  return null
}
