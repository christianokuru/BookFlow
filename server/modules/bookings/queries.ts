import { and, asc, count, desc, eq, gte, ilike, lt, or, sql, type SQL } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { z } from 'zod'
import type { bookingListQuery } from '../../../shared/schemas/booking'
import type { BookingDetailDto, BookingListItemDto, Page } from '../../../shared/types/api'
import { isReschedulable } from '../../../shared/utils/booking-state'
import type { PaymentStatus, Role } from '../../../shared/utils/constants'
import { can } from '../../../shared/utils/permissions'
import { bookings, bookingStatusHistory, businesses, payments, staffMembers, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { notFound } from '../../lib/errors'
import { getPaymentSummary } from '../payments/service'
import { allowedTransitions } from './policy'

interface Viewer { businessId: string, role: Role }
type ListQuery = z.output<typeof bookingListQuery>

/** `%` and `_` typed by the user are literal characters, not wildcards. */
export const containsPattern = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`

const ORDER: Record<ListQuery['sort'], SQL[]> = {
  starts_asc: [asc(bookings.startsAt), asc(bookings.id)],
  starts_desc: [desc(bookings.startsAt), desc(bookings.id)],
  created_desc: [desc(bookings.createdAt), desc(bookings.id)]
}

export async function listBookings(ctx: AppContext, viewer: Viewer, query: ListQuery): Promise<Page<BookingListItemDto>> {
  const where = and(
    eq(bookings.businessId, viewer.businessId),
    query.status ? eq(bookings.status, query.status) : undefined,
    query.staffId ? eq(bookings.staffId, query.staffId) : undefined,
    query.serviceId ? eq(bookings.serviceId, query.serviceId) : undefined,
    query.customerId ? eq(bookings.customerId, query.customerId) : undefined,
    ...await dateFilters(ctx, viewer.businessId, query),
    query.search ? searchFilter(query.search) : undefined
  )
  const [rows, totals] = await Promise.all([
    selectBookings(ctx, where).orderBy(...ORDER[query.sort]).limit(query.pageSize).offset((query.page - 1) * query.pageSize),
    ctx.db.select({ value: count() }).from(bookings).where(where)
  ])
  return { items: rows.map(row => toListItem(row, viewer.role)), total: totals[0]!.value, page: query.page, pageSize: query.pageSize }
}

export async function getBookingDetail(ctx: AppContext, viewer: Viewer, bookingId: string, now = new Date()): Promise<BookingDetailDto> {
  const { businessId, role } = viewer
  const [[row], history, payment] = await Promise.all([
    selectBookings(ctx, and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId))),
    ctx.db
      .select({ entry: bookingStatusHistory, actorName: user.name })
      .from(bookingStatusHistory)
      .leftJoin(user, eq(user.id, bookingStatusHistory.actorUserId))
      .where(and(eq(bookingStatusHistory.bookingId, bookingId), eq(bookingStatusHistory.businessId, businessId)))
      .orderBy(asc(bookingStatusHistory.createdAt)),
    can(role, 'payments:read') ? getPaymentSummary(ctx.db, businessId, bookingId) : null
  ])
  if (!row) throw notFound('Booking')
  const { booking } = row
  return {
    ...toListItem(row, role),
    bufferMinutes: booking.bufferMinutes,
    depositMinor: booking.depositMinor,
    customerNote: booking.customerNote,
    cancellationReason: booking.cancellationReason,
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    allowedTransitions: allowedTransitions(booking, now),
    canReschedule: isReschedulable(booking.status),
    payment,
    history: history.map(({ entry, actorName }) => ({
      id: entry.id,
      event: entry.event,
      fromStatus: entry.fromStatus,
      toStatus: entry.toStatus,
      previousStartsAt: entry.previousStartsAt?.toISOString() ?? null,
      newStartsAt: entry.newStartsAt?.toISOString() ?? null,
      actor: entry.actor,
      actorName,
      note: entry.note,
      createdAt: entry.createdAt.toISOString()
    }))
  }
}

const selectBookings = (ctx: AppContext, where: SQL | undefined) => ctx.db
  .select({ booking: bookings, staffName: staffMembers.name, paymentStatus: payments.status })
  .from(bookings)
  .innerJoin(staffMembers, eq(staffMembers.id, bookings.staffId))
  .leftJoin(payments, eq(payments.bookingId, bookings.id))
  .where(where)
  .$dynamic()

interface BookingRow { booking: typeof bookings.$inferSelect, staffName: string, paymentStatus: PaymentStatus | null }

function toListItem({ booking, staffName, paymentStatus }: BookingRow, role: Role): BookingListItemDto {
  return {
    id: booking.id,
    reference: booking.reference,
    status: booking.status,
    source: booking.source,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    serviceId: booking.serviceId,
    serviceName: booking.serviceName,
    durationMinutes: booking.durationMinutes,
    staff: { id: booking.staffId, name: staffName },
    customer: { id: booking.customerId, name: booking.customerName, email: booking.customerEmail, phone: booking.customerPhone },
    priceMinor: booking.priceMinor,
    currency: booking.currency,
    paymentStatus: can(role, 'payments:read') ? paymentStatus : null,
    createdAt: booking.createdAt.toISOString()
  }
}

function searchFilter(term: string): SQL | undefined {
  const pattern = containsPattern(term)
  const digits = /^[\d\s().+-]+$/.test(term) ? term.replace(/\D/g, '') : ''
  return or(
    ilike(bookings.reference, pattern),
    ilike(bookings.customerName, pattern),
    ilike(bookings.customerEmail, pattern),
    ilike(bookings.customerPhone, pattern),
    // Phone numbers are stored as typed: "0803 123" should also find "08031234567".
    digits.length >= 3 ? sql`regexp_replace(${bookings.customerPhone}, '\\D', '', 'g') LIKE ${`%${digits}%`}` : undefined
  )
}

/** `from` and `to` are whole days on the business's own calendar. */
async function dateFilters(ctx: AppContext, businessId: string, { from, to }: ListQuery): Promise<SQL[]> {
  if (!from && !to) return []
  const [business] = await ctx.db.select({ timezone: businesses.timezone }).from(businesses).where(eq(businesses.id, businessId))
  if (!business) throw notFound('Business')
  const startOf = (date: string, days = 0) =>
    DateTime.fromISO(date, { zone: business.timezone }).plus({ days }).startOf('day').toJSDate()
  return [
    ...(from ? [gte(bookings.startsAt, startOf(from))] : []),
    ...(to ? [lt(bookings.startsAt, startOf(to, 1))] : [])
  ]
}
