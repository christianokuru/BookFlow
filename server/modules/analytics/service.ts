import { and, count, desc, eq, gte, lt, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import type { AnalyticsDto } from '../../../shared/types/api'
import type { BookingStatus } from '../../../shared/utils/constants'
import type { Executor } from '../../db/client'
import { bookings, businesses, customers, payments, paymentTransactions, services } from '../../db/schema'
import { notFound } from '../../lib/errors'
import { resolveRange, type AnalyticsQuery, type AnalyticsRange } from './range'

const TOP_SERVICES = 5
const RECENT_CUSTOMERS = 5

interface Scope { db: Executor, businessId: string, timezone: string, currency: string, range: AnalyticsRange, now: Date }

/**
 * Bookings are attributed to the day of the appointment and money to the day it was received, both
 * in the business timezone. Money in another currency (from before a currency change) is left out
 * because it cannot be added up.
 */
export async function getAnalytics(db: Executor, businessId: string, query: AnalyticsQuery, now = new Date()): Promise<AnalyticsDto> {
  const [business] = await db
    .select({ timezone: businesses.timezone, currency: businesses.currency })
    .from(businesses)
    .where(eq(businesses.id, businessId))
  if (!business) throw notFound('Business')
  const { timezone, currency } = business
  const range = resolveRange(query, timezone, now)
  const scope: Scope = { db, businessId, timezone, currency, range, now }

  const [bookingDays, revenueDays, [snapshot], popularServices, recentCustomers] = await Promise.all([
    getBookingDays(scope), getRevenueDays(scope), getSnapshot(scope), getPopularServices(scope), getRecentCustomers(scope)
  ])

  const bookingsByDate = new Map(bookingDays.map(day => [day.date, day]))
  const revenueByDate = new Map(revenueDays.map(day => [day.date, day.revenueMinor]))
  // The two daily queries also cover the comparison period, which is every date before the range.
  const current = bookingDays.filter(day => day.date >= range.from)
  const totalBookings = sum(current, day => day.bookings)
  const cancelled = sum(current, day => day.cancelled)
  const trend = range.dates.map(date => ({
    date, bookings: bookingsByDate.get(date)?.bookings ?? 0, revenueMinor: revenueByDate.get(date) ?? 0
  }))

  return {
    from: range.from, to: range.to, timezone, currency,
    totals: {
      bookings: totalBookings,
      previousBookings: sum(bookingDays, day => day.bookings) - totalBookings,
      completed: sum(current, day => day.completed),
      cancelled,
      noShows: sum(current, day => day.noShows),
      cancellationRate: totalBookings ? cancelled / totalBookings : 0,
      revenueMinor: sum(trend, day => day.revenueMinor),
      previousRevenueMinor: sum(revenueDays.filter(day => day.date < range.from), day => day.revenueMinor),
      ...snapshot!
    },
    trend,
    byWeekday: [1, 2, 3, 4, 5, 6, 7].map(weekday => ({
      weekday, bookings: sum(current.filter(day => day.weekday === weekday), day => day.bookings)
    })),
    popularServices,
    recentCustomers: recentCustomers.map(customer => ({ ...customer, createdAt: customer.createdAt.toISOString() }))
  }
}

const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0)

const netAmount = sql`CASE WHEN ${paymentTransactions.kind} = 'refund' THEN -${paymentTransactions.amountMinor} ELSE ${paymentTransactions.amountMinor} END`
const isRevenue = ({ businessId, currency }: Scope, from: Date, to: Date) => and(
  eq(paymentTransactions.businessId, businessId),
  eq(paymentTransactions.status, 'succeeded'),
  gte(paymentTransactions.occurredAt, from),
  lt(paymentTransactions.occurredAt, to),
  eq(payments.currency, currency)
)
const localDay = (column: AnyPgColumn, timezone: string): SQL<string> => sql`to_char(${column} AT TIME ZONE ${timezone}, 'YYYY-MM-DD')`

function getBookingDays({ db, businessId, timezone, range }: Scope) {
  const withStatus = (status: BookingStatus) => sql`count(*) FILTER (WHERE ${bookings.status} = ${status})`.mapWith(Number)
  return db
    .select({
      date: localDay(bookings.startsAt, timezone),
      weekday: sql`EXTRACT(ISODOW FROM min(${bookings.startsAt} AT TIME ZONE ${timezone}))`.mapWith(Number),
      bookings: count(),
      completed: withStatus('completed'),
      cancelled: withStatus('cancelled'),
      noShows: withStatus('no_show')
    })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), gte(bookings.startsAt, range.previousStart), lt(bookings.startsAt, range.end)))
    .groupBy(sql`1`)
}

function getRevenueDays(scope: Scope) {
  return scope.db
    .select({ date: localDay(paymentTransactions.occurredAt, scope.timezone), revenueMinor: sql`SUM(${netAmount})`.mapWith(Number) })
    .from(paymentTransactions)
    .innerJoin(payments, eq(payments.id, paymentTransactions.paymentId))
    .where(isRevenue(scope, scope.range.previousStart, scope.range.end))
    .groupBy(sql`1`)
}

/** Single-number figures that need their own filters, in one round trip. */
function getSnapshot({ db, businessId, currency, range, now }: Scope) {
  const upcoming = db
    .select({ value: count() })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), sql`${bookings.status} IN ('pending', 'confirmed')`, gte(bookings.startsAt, now)))
  const outstanding = db
    .select({ value: sql`COALESCE(SUM(GREATEST(0, ${payments.amountMinor} - ${payments.paidMinor} + ${payments.refundedMinor})), 0)` })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(
      eq(payments.businessId, businessId), eq(payments.currency, currency), sql`${bookings.status} <> 'cancelled'`,
      gte(bookings.startsAt, range.start), lt(bookings.startsAt, range.end)
    ))
  const newCustomers = db
    .select({ value: count() })
    .from(customers)
    .where(and(eq(customers.businessId, businessId), gte(customers.createdAt, range.start), lt(customers.createdAt, range.end)))
  return db
    .select({
      upcoming: sql`(${upcoming})`.mapWith(Number),
      outstandingMinor: sql`(${outstanding})`.mapWith(Number),
      newCustomers: sql`(${newCustomers})`.mapWith(Number)
    })
    .from(businesses)
    .where(eq(businesses.id, businessId))
}

/** Services booked or paid for in the range; the two are counted by different dates, hence the two aggregates. */
function getPopularServices(scope: Scope) {
  const { db, businessId, range } = scope
  const booked = db
    .select({ serviceId: bookings.serviceId, bookings: count().as('bookings') })
    .from(bookings)
    .where(and(eq(bookings.businessId, businessId), gte(bookings.startsAt, range.start), lt(bookings.startsAt, range.end)))
    .groupBy(bookings.serviceId)
    .as('booked')
  const earned = db
    .select({ serviceId: bookings.serviceId, revenue: sql`SUM(${netAmount})`.as('revenue') })
    .from(paymentTransactions)
    .innerJoin(payments, eq(payments.id, paymentTransactions.paymentId))
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(isRevenue(scope, range.start, range.end))
    .groupBy(bookings.serviceId)
    .as('earned')
  const bookingCount = sql`COALESCE(${booked.bookings}, 0)`.mapWith(Number)
  const revenueMinor = sql`COALESCE(${earned.revenue}, 0)`.mapWith(Number)
  return db
    .select({ serviceId: services.id, name: services.name, bookings: bookingCount, revenueMinor })
    .from(services)
    .leftJoin(booked, eq(booked.serviceId, services.id))
    .leftJoin(earned, eq(earned.serviceId, services.id))
    .where(and(eq(services.businessId, businessId), sql`(${booked.serviceId} IS NOT NULL OR ${earned.serviceId} IS NOT NULL)`))
    .orderBy(desc(bookingCount), desc(revenueMinor), services.name)
    .limit(TOP_SERVICES)
}

function getRecentCustomers({ db, businessId }: Scope) {
  return db
    .select({ id: customers.id, name: customers.name, email: customers.email, createdAt: customers.createdAt })
    .from(customers)
    .where(eq(customers.businessId, businessId))
    .orderBy(desc(customers.createdAt))
    .limit(RECENT_CUSTOMERS)
}
