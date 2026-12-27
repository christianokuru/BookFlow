import { and, asc, eq, gt, gte, inArray, isNull, lt, lte, ne } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { z } from 'zod'
import type { availabilityQuery, dashboardAvailabilityQuery } from '../../../shared/schemas/booking'
import type { AvailabilityDto } from '../../../shared/types/api'
import { SLOT_HOLDING_STATUSES } from '../../../shared/utils/booking-state'
import type { Executor } from '../../db/client'
import {
  availabilityExceptions, blockedPeriods, bookings, businessBreaks, businesses, businessHours, businessSettings,
  services, staffMembers
} from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { ownsSlug } from '../business/slug'
import { generateAvailability, type Occupancy, type Schedule } from './slots'

/** Longest time one booking can hold a calendar: the maximum duration plus the maximum buffer. */
const MAX_BUSY_MS = (1440 + 480) * 60_000

export interface TenantClock { id: string, timezone: string }
type Settings = typeof businessSettings.$inferSelect
export interface DateRange { from: string, to: string }

/** Opening hours, breaks, exceptions and active staff. Run on the pool, not inside a transaction: it queries in parallel. */
export async function loadSchedule(db: AppContext['db'], businessId: string, { from, to }: DateRange): Promise<Schedule> {
  const [hours, breaks, exceptions, staff] = await Promise.all([
    db.select({ weekday: businessHours.weekday, startsAt: businessHours.opensAt, endsAt: businessHours.closesAt })
      .from(businessHours)
      .where(eq(businessHours.businessId, businessId)),
    db.select({ weekday: businessBreaks.weekday, startsAt: businessBreaks.startsAt, endsAt: businessBreaks.endsAt })
      .from(businessBreaks)
      .where(eq(businessBreaks.businessId, businessId)),
    db.select({
      date: availabilityExceptions.date,
      kind: availabilityExceptions.kind,
      opensAt: availabilityExceptions.opensAt,
      closesAt: availabilityExceptions.closesAt
    })
      .from(availabilityExceptions)
      .where(and(eq(availabilityExceptions.businessId, businessId), gte(availabilityExceptions.date, from), lte(availabilityExceptions.date, to))),
    db.select({ id: staffMembers.id })
      .from(staffMembers)
      .where(and(eq(staffMembers.businessId, businessId), eq(staffMembers.isActive, true)))
      .orderBy(asc(staffMembers.sortOrder), asc(staffMembers.createdAt))
  ])
  return { hours, breaks, exceptions, staffIds: staff.map(s => s.id) }
}

/** Narrows a schedule to one staff member. Inactive and foreign ids are equally not found. */
export function forStaff(schedule: Schedule, staffId: string | null | undefined): Schedule {
  if (!staffId) return schedule
  if (!schedule.staffIds.includes(staffId)) throw notFound('Staff member')
  return { ...schedule, staffIds: [staffId] }
}

/** Blocked periods and slot-holding bookings that can affect the given local dates. */
export async function loadOccupancy(
  db: Executor,
  business: TenantClock,
  range: DateRange,
  options: { bufferMinutes: number, excludeBookingId?: string }
): Promise<Occupancy> {
  const zone = { zone: business.timezone }
  const start = DateTime.fromISO(range.from, zone).startOf('day').toJSDate()
  const end = DateTime.fromISO(range.to, zone).plus({ days: 1 }).startOf('day').plus({ minutes: options.bufferMinutes }).toJSDate()
  const blocks = await db
    .select({ staffId: blockedPeriods.staffId, startsAt: blockedPeriods.startsAt, endsAt: blockedPeriods.endsAt })
    .from(blockedPeriods)
    .where(and(eq(blockedPeriods.businessId, business.id), lt(blockedPeriods.startsAt, end), gt(blockedPeriods.endsAt, start)))
  const taken = await db
    .select({ staffId: bookings.staffId, startsAt: bookings.startsAt, busyUntil: bookings.busyUntil })
    .from(bookings)
    .where(and(
      eq(bookings.businessId, business.id),
      inArray(bookings.status, [...SLOT_HOLDING_STATUSES]),
      lt(bookings.startsAt, end),
      gt(bookings.busyUntil, start),
      // Implied by the line above, but lets the (business_id, starts_at) index bound the scan.
      gt(bookings.startsAt, new Date(start.getTime() - MAX_BUSY_MS)),
      options.excludeBookingId ? ne(bookings.id, options.excludeBookingId) : undefined
    ))
  return { blocks, bookings: taken }
}

export async function findBusinessBySlug(db: Executor, slug: string) {
  const [row] = await db
    .select({ business: businesses, settings: businessSettings })
    .from(businesses)
    .innerJoin(businessSettings, eq(businessSettings.businessId, businesses.id))
    .where(and(ownsSlug(slug), isNull(businesses.suspendedAt)))
  if (!row) throw notFound('Business')
  return row
}

export async function findBusinessById(db: Executor, businessId: string) {
  const [row] = await db
    .select({ business: businesses, settings: businessSettings })
    .from(businesses)
    .innerJoin(businessSettings, eq(businessSettings.businessId, businesses.id))
    .where(eq(businesses.id, businessId))
  if (!row) throw notFound('Business')
  return row
}

/** A service that can be booked now: owned by the tenant, active and not deleted. */
export async function findBookableService(db: Executor, businessId: string, serviceId: string) {
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.businessId, businessId), eq(services.isActive, true), isNull(services.deletedAt)))
  if (!service) throw notFound('Service')
  return service
}

export const bookingClosed = () =>
  new AppError('BOOKING_CLOSED', 'Online booking is not available right now. Please contact the business directly.')

export async function getAvailability(ctx: AppContext, input: DateRange & {
  business: TenantClock
  settings: Pick<Settings, 'slotIntervalMinutes' | 'maxAdvanceDays'>
  minNoticeMinutes: number
  durationMinutes: number
  bufferMinutes: number
  staffId?: string | null
  excludeBookingId?: string
  now: Date
}): Promise<AvailabilityDto> {
  const { business, settings, from, to } = input
  const [schedule, occupancy] = await Promise.all([
    loadSchedule(ctx.db, business.id, input),
    loadOccupancy(ctx.db, business, input, input)
  ])
  const days = generateAvailability({
    ...forStaff(schedule, input.staffId),
    ...occupancy,
    timezone: business.timezone,
    durationMinutes: input.durationMinutes,
    bufferMinutes: input.bufferMinutes,
    slotIntervalMinutes: settings.slotIntervalMinutes,
    minNoticeMinutes: input.minNoticeMinutes,
    maxAdvanceDays: settings.maxAdvanceDays,
    now: input.now
  }, from, to)
  return { timezone: business.timezone, days }
}

type AvailabilityQuery = z.output<typeof availabilityQuery>

export async function getPublicAvailability(ctx: AppContext, slug: string, query: AvailabilityQuery, now = new Date()): Promise<AvailabilityDto> {
  const { business, settings } = await findBusinessBySlug(ctx.db, slug)
  if (!settings.bookingEnabled) throw bookingClosed()
  const { durationMinutes, bufferMinutes } = await findBookableService(ctx.db, business.id, query.serviceId)
  return getAvailability(ctx, { ...query, business, settings, minNoticeMinutes: settings.minNoticeMinutes, durationMinutes, bufferMinutes, now })
}

/** What is being placed: a service, or an existing booking that keeps the duration it was sold with. */
async function findDuration(db: Executor, businessId: string, { serviceId, bookingId }: { serviceId?: string, bookingId?: string }) {
  if (!bookingId) return findBookableService(db, businessId, serviceId!)
  const [booking] = await db
    .select({ durationMinutes: bookings.durationMinutes, bufferMinutes: bookings.bufferMinutes })
    .from(bookings)
    .where(and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId)))
  if (!booking) throw notFound('Booking')
  return booking
}

/** The business may book its own calendar at short notice and while online booking is paused. */
export async function getDashboardAvailability(
  ctx: AppContext, businessId: string, query: z.output<typeof dashboardAvailabilityQuery>, now = new Date()
): Promise<AvailabilityDto> {
  const [{ business, settings }, { durationMinutes, bufferMinutes }] = await Promise.all([
    findBusinessById(ctx.db, businessId),
    findDuration(ctx.db, businessId, query)
  ])
  return getAvailability(ctx, {
    ...query, business, settings, minNoticeMinutes: 0, durationMinutes, bufferMinutes, excludeBookingId: query.bookingId, now
  })
}
