import { and, asc, count, eq, gte, inArray, sql, type AnyColumn } from 'drizzle-orm'
import type { PgTable } from 'drizzle-orm/pg-core'
import type { AdminOverviewDto } from '../../../shared/types/api'
import { PLATFORM, type PlanId } from '../../../shared/utils/constants'
import type { Executor } from '../../db/client'
import { bookings, businesses, emailNotifications, plans, subscriptions, verifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { resolveRange } from '../analytics/range'
import { activePlanId } from '../billing/limits'
import { findGateway } from '../payments/providers'
import { countUnfinished, incomeByDay, sumIncome } from './income'
import { countSegments, newestVendors } from './vendors'

const NEWEST = 5

/** Rows created per day in Lagos, from the start of the comparison period. */
const createdPerDay = (db: Executor, table: PgTable, createdAt: AnyColumn, since: Date) => db
  .select({ date: sql<string>`to_char(${createdAt} AT TIME ZONE ${sql.raw(`'${PLATFORM.timezone}'`)}, 'YYYY-MM-DD')`, value: count() })
  .from(table).where(gte(createdAt, since)).groupBy(sql`1`)

export async function getOverview(ctx: AppContext, now = new Date()): Promise<AdminOverviewDto> {
  const { db } = ctx
  const range = resolveRange({ range: 'last_30_days' }, PLATFORM.timezone, now)
  const [income, incomeDays, bookingDays, vendorDays, planMix, segments, [active], [waiting], [failed], unfinishedPayments, newest] = await Promise.all([
    sumIncome(db, range),
    incomeByDay(db, range.start),
    createdPerDay(db, bookings, bookings.createdAt, range.previousStart),
    createdPerDay(db, businesses, businesses.createdAt, range.previousStart),
    db.select({ id: plans.id, name: plans.name, vendors: count(subscriptions.id) }).from(plans)
      .leftJoin(subscriptions, eq(plans.id, activePlanId)).groupBy(plans.id).orderBy(asc(plans.sortOrder)),
    countSegments(db),
    db.select({ total: sql`count(DISTINCT ${bookings.businessId})`.mapWith(Number) }).from(bookings).where(gte(bookings.createdAt, range.start)),
    db.select({ total: count() }).from(verifications).where(eq(verifications.status, 'submitted')),
    db.select({ total: count() }).from(emailNotifications)
      .where(and(inArray(emailNotifications.status, ['failed', 'bounced', 'complained']), gte(emailNotifications.createdAt, sql`now() - interval '7 days'`))),
    countUnfinished(db),
    newestVendors(db, NEWEST)
  ])

  const [incomeOn, bookingsOn, vendorsOn] = [incomeDays, bookingDays, vendorDays].map(days => new Map(days.map(day => [day.date, day.value])))
  const trend = range.dates.map(date => ({
    date, incomeMinor: incomeOn!.get(date) ?? 0, bookings: bookingsOn!.get(date) ?? 0, vendors: vendorsOn!.get(date) ?? 0
  }))
  const sum = (days: { date: string, value: number }[], current: boolean) =>
    days.reduce((total, day) => total + (day.date >= range.from === current ? day.value : 0), 0)
  return {
    currency: PLATFORM.currency,
    testMode: !!findGateway(ctx.env)?.isTest,
    totals: {
      ...income, vendors: segments.all, newVendors: sum(vendorDays, true), previousNewVendors: sum(vendorDays, false), activeVendors: active!.total,
      bookings: sum(bookingDays, true), previousBookings: sum(bookingDays, false)
    },
    trend,
    plans: planMix.map(plan => ({ ...plan, id: plan.id as PlanId })),
    segments, waitingVerifications: waiting!.total, unfinishedPayments, failedEmails: failed!.total, newest
  }
}
