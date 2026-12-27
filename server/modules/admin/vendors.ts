import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, max, or, sql, type SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { vendorListQuery } from '../../../shared/schemas/admin'
import type { Page, VendorDetailDto, VendorListItemDto } from '../../../shared/types/api'
import { VENDOR_SEGMENTS, type PlanId, type VendorSegment } from '../../../shared/utils/constants'
import type { Executor } from '../../db/client'
import {
  bookings, businesses, businessSettings, customers, memberships, payments, plans, session, subscriptions, user, verifications
} from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { notFound } from '../../lib/errors'
import { containsPattern } from '../../lib/search'
import { getAnalytics } from '../analytics/service'
import { activePlanId, monthStart } from '../billing/limits'
import { getSubscription } from '../billing/service'
import { mediaUrl } from '../media/service'
import { showsBadge } from '../verification/badge'
import { listAdminPayments, sumPaidBy } from './income'
import { listActions } from './log'

const daysAgo = (days: number) => sql`now() - make_interval(days => ${sql.raw(String(days))})`
const countWhere = (condition: SQL) => sql`count(*) FILTER (WHERE ${condition})`.mapWith(Number)

/** Per vendor, over the last 60 days only, so its cost does not grow with the vendor's age. */
const activityOf = (db: Executor) => db
  .select({
    recent: countWhere(sql`${bookings.createdAt} >= ${daysAgo(30)}`).as('recent'),
    previous: countWhere(sql`${bookings.createdAt} < ${daysAgo(30)}`).as('previous'),
    month: countWhere(sql`${bookings.createdAt} >= ${monthStart}`).as('month')
  })
  .from(bookings)
  .where(and(eq(bookings.businessId, businesses.id), gte(bookings.createdAt, daysAgo(60))))
  .as('activity')
const lastBookingOf = (db: Executor) => db
  .select({ at: bookings.createdAt }).from(bookings).where(eq(bookings.businessId, businesses.id))
  .orderBy(desc(bookings.createdAt)).limit(1).as('last_booking')
const ownerOf = (db: Executor) => db
  .select({ name: user.name, email: user.email }).from(memberships).innerJoin(user, eq(user.id, memberships.userId))
  .where(and(eq(memberships.businessId, businesses.id), eq(memberships.role, 'owner')))
  .orderBy(asc(memberships.createdAt)).limit(1).as('owner')

type Activity = ReturnType<typeof activityOf>
type LastBooking = ReturnType<typeof lastBookingOf>

/** Every segment that asks for action leaves suspended vendors out. */
function segmentConditions(activity: Activity, last: LastBooking): Record<VendorSegment, SQL> {
  const trading = isNull(businesses.suspendedAt)
  return {
    all: sql`true`,
    paid: sql`${plans.id} <> 'free'`,
    // Plans do not renew by themselves. Two weeks after the end it is no longer a reminder.
    ending: and(trading, sql`${subscriptions.planId} <> 'free'
      AND ${subscriptions.currentPeriodEnd} BETWEEN ${daysAgo(14)} AND now() + interval '7 days'`)!,
    upgrade: and(trading, sql`${activity.month} >= ${plans.maxBookingsPerMonth} * 0.8`)!,
    quiet: and(trading, sql`${activity.previous} >= 4 AND ${activity.recent} * 2 <= ${activity.previous}`)!,
    stuck: and(trading, sql`${last.at} IS NULL AND ${businesses.createdAt} < ${daysAgo(1)}`)!,
    verified: showsBadge,
    suspended: sql`${businesses.suspendedAt} IS NOT NULL`
  }
}

function searchCondition(search: string | undefined, owner: ReturnType<typeof ownerOf>): SQL | undefined {
  if (!search) return undefined
  const pattern = containsPattern(search)
  return or(...[businesses.name, businesses.slug, businesses.email, businesses.phone, owner.name, owner.email].map(column => ilike(column, pattern)))
}

interface VendorQuery {
  segment?: VendorSegment, search?: string, businessId?: string, sort?: z.output<typeof vendorListQuery>['sort'], limit: number, offset?: number
}

async function findVendors(db: Executor, query: VendorQuery): Promise<{ items: VendorListItemDto[], total: number }> {
  const [activity, last, owner] = [activityOf(db), lastBookingOf(db), ownerOf(db)]
  const order = {
    newest: [], name: [asc(sql`lower(${businesses.name})`)],
    bookings: [desc(activity.recent)], activity: [sql`${last.at} DESC NULLS LAST`]
  }[query.sort ?? 'newest']
  const rows = await db.select({
    business: businesses, plan: { id: plans.id, name: plans.name, limit: plans.maxBookingsPerMonth }, paidUntil: subscriptions.currentPeriodEnd,
    owner: { name: owner.name, email: owner.email }, verified: showsBadge,
    recent: activity.recent, previous: activity.previous, month: activity.month, lastBookingAt: last.at,
    total: sql`count(*) OVER ()`.mapWith(Number)
  }).from(businesses)
    .innerJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
    .innerJoin(plans, eq(plans.id, activePlanId))
    .innerJoinLateral(activity, sql`true`)
    .leftJoinLateral(last, sql`true`)
    .leftJoinLateral(owner, sql`true`)
    .where(and(
      query.businessId ? eq(businesses.id, query.businessId) : undefined,
      segmentConditions(activity, last)[query.segment ?? 'all'],
      searchCondition(query.search, owner)
    ))
    .orderBy(...order, desc(businesses.createdAt), asc(businesses.id)).limit(query.limit).offset(query.offset ?? 0)

  return {
    total: rows[0]?.total ?? 0,
    items: rows.map(({ business, plan, ...row }) => ({
      id: business.id, name: business.name, slug: business.slug, logoUrl: mediaUrl(business.logoAssetId), category: business.category,
      city: business.city, phone: business.phone, email: business.email, timezone: business.timezone, owner: row.owner,
      planId: plan.id as PlanId, planName: plan.name, paidUntil: row.paidUntil?.toISOString() ?? null,
      verified: row.verified, suspended: !!business.suspendedAt,
      newBookings: row.recent, previousBookings: row.previous, monthBookings: row.month, monthLimit: plan.limit,
      lastBookingAt: row.lastBookingAt?.toISOString() ?? null, createdAt: business.createdAt.toISOString()
    }))
  }
}

export async function listVendors(db: Executor, { page, pageSize, ...query }: z.output<typeof vendorListQuery>): Promise<Page<VendorListItemDto>> {
  return { ...await findVendors(db, { ...query, limit: pageSize, offset: (page - 1) * pageSize }), page, pageSize }
}
export const newestVendors = async (db: Executor, limit: number) => (await findVendors(db, { limit })).items

export async function countSegments(db: Executor): Promise<Record<VendorSegment, number>> {
  const [activity, last] = [activityOf(db), lastBookingOf(db)]
  const conditions = segmentConditions(activity, last)
  const [row] = await db
    .select(Object.fromEntries(VENDOR_SEGMENTS.map(segment => [segment, countWhere(conditions[segment])])) as Record<VendorSegment, SQL<number>>)
    .from(businesses)
    .innerJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
    .innerJoin(plans, eq(plans.id, activePlanId))
    .innerJoinLateral(activity, sql`true`)
    .leftJoinLateral(last, sql`true`)
  return row!
}

/** One vendor in full. Customers appear as a number only: running BookFlow does not need their names. */
export async function getVendor(ctx: AppContext, businessId: string): Promise<VendorDetailDto> {
  const { db } = ctx
  const { items: [vendor] } = await findVendors(db, { businessId, limit: 1 })
  if (!vendor) throw notFound('Vendor')
  const withStatus = (...statuses: (typeof bookings.$inferSelect)['status'][]) => countWhere(inArray(bookings.status, statuses))
  const [[row], [totals], [people], [members], [sales], analytics, subscription, paid, paidToUsMinor, history] = await Promise.all([
    db.select({ business: businesses, bookingEnabled: businessSettings.bookingEnabled, verification: verifications.status }).from(businesses)
      .innerJoin(businessSettings, eq(businessSettings.businessId, businesses.id))
      .leftJoin(verifications, eq(verifications.businessId, businesses.id)).where(eq(businesses.id, businessId)),
    db.select({
      bookings: count(), completed: withStatus('completed'), cancelled: withStatus('cancelled'), noShows: withStatus('no_show'),
      upcoming: countWhere(sql`${bookings.status} IN ('pending', 'confirmed') AND ${bookings.startsAt} > now()`)
    }).from(bookings).where(eq(bookings.businessId, businessId)),
    db.select({ customers: count() }).from(customers).where(eq(customers.businessId, businessId)),
    db.select({ total: sql`count(DISTINCT ${memberships.userId})`.mapWith(Number), lastSeenAt: max(session.updatedAt) }).from(memberships)
      .leftJoin(session, eq(session.userId, memberships.userId)).where(eq(memberships.businessId, businessId)),
    db.select({ total: sql`COALESCE(SUM(${payments.paidMinor} - ${payments.refundedMinor}), 0)`.mapWith(Number) }).from(payments)
      .innerJoin(businesses, and(eq(businesses.id, payments.businessId), eq(businesses.currency, payments.currency)))
      .where(eq(payments.businessId, businessId)),
    getAnalytics(db, businessId, { range: 'last_30_days' }),
    getSubscription(ctx, businessId),
    listAdminPayments(db, { status: 'paid', businessId, page: 1, pageSize: 20 }),
    sumPaidBy(db, businessId),
    listActions(db, businessId)
  ])
  const { recentCustomers: _people, ...performance } = analytics
  return {
    ...vendor,
    currency: row!.business.currency,
    suspendedAt: row!.business.suspendedAt?.toISOString() ?? null,
    suspendedReason: row!.business.suspendedReason,
    bookingEnabled: row!.bookingEnabled,
    verificationStatus: row!.verification ?? 'none',
    teamMembers: members!.total,
    lastSeenAt: members!.lastSeenAt?.toISOString() ?? null,
    allTime: { ...totals!, customers: people!.customers, salesMinor: sales!.total, paidToUsMinor },
    performance, subscription, payments: paid.items, history
  }
}
