import { and, eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { BookingStatus } from '../../../shared/utils/constants'
import type { Tx } from '../../db/client'
import { bookings } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError } from '../../lib/errors'
import { enforceLimit } from '../../lib/rate-limit'
import { findBusinessById, forStaff, loadOccupancy, loadSchedule } from '../availability/service'
import { findFreeStaff } from '../availability/slots'
import { dispatchEmails } from '../notifications/dispatch'
import { queueBookingEmails } from '../notifications/outbox'
import { claimSlot, isOverlapError, lockBooking, lockCalendar, recordHistory, slotUnavailable, type Actor } from './calendar'
import { assertCustomerMay, assertReschedulable, assertTransition } from './policy'

interface Target { businessId: string, bookingId: string, actor: Actor, now: Date }

interface StatusChange extends Target { status: BookingStatus, reason: string | null }

/** Changes the status inside the caller's transaction. Emails are queued; the caller sends them after committing. */
export async function applyStatus(tx: Tx, ctx: AppContext, { businessId, bookingId, actor, status, reason, now }: StatusChange): Promise<void> {
      const booking = await lockBooking(tx, businessId, bookingId)
      const settings = await lockCalendar(tx, businessId)
      if (actor.type === 'customer') assertCustomerMay('cancel', booking, settings, now)
      assertTransition(booking, status, now)

      await tx
        .update(bookings)
        .set({ status, ...(status === 'cancelled' && { cancelledAt: now, cancellationReason: reason }) })
        .where(and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId)))
      await recordHistory(tx, actor, { businessId, bookingId, event: 'status_changed', fromStatus: booking.status, toStatus: status, note: reason })
      if (status === 'confirmed' || status === 'cancelled') {
        await queueBookingEmails(tx, ctx, bookingId, status, { actor: actor.type })
      }
}

export async function changeStatus(ctx: AppContext, input: StatusChange): Promise<void> {
  try {
    await ctx.db.transaction(tx => applyStatus(tx, ctx, input))
  } catch (error) {
    // A no-show frees its slot, so someone else may hold it by the time it is corrected.
    if (isOverlapError(error)) {
      throw new AppError('SLOT_UNAVAILABLE', `Another booking now holds this time, so it cannot be marked as ${input.status}.`)
    }
    throw error
  }
  ctx.defer(() => dispatchEmails(ctx))
}

/** Moves a booking. Without `staffId` it stays with its current staff member while they are active. */
export async function rescheduleBooking(ctx: AppContext, input: Target & { startsAt: Date, staffId: string | null }): Promise<void> {
  const { businessId, bookingId, actor, startsAt, now } = input
  const { business } = await findBusinessById(ctx.db, businessId)
  const date = DateTime.fromJSDate(startsAt, { zone: business.timezone }).toISODate()!
  const range = { from: date, to: date }
  const schedule = await loadSchedule(ctx.db, businessId, range)

  const moved = await ctx.db.transaction(async (tx) => {
    const booking = await lockBooking(tx, businessId, bookingId)
    const settings = await lockCalendar(tx, businessId)
    if (actor.type === 'customer') assertCustomerMay('reschedule', booking, settings, now)
    else assertReschedulable(booking.status)

    const staffId = input.staffId ?? keepStaff(booking.staffId, schedule.staffIds)
    if (booking.startsAt.getTime() === startsAt.getTime() && booking.staffId === staffId) return false

    const occupancy = await loadOccupancy(tx, business, range, { bufferMinutes: booking.bufferMinutes, excludeBookingId: bookingId })
    const candidates = findFreeStaff({
      ...forStaff(schedule, staffId),
      ...occupancy,
      timezone: business.timezone,
      // The booking keeps the terms it was made on, even if the service has changed since.
      durationMinutes: booking.durationMinutes,
      bufferMinutes: booking.bufferMinutes,
      slotIntervalMinutes: settings.slotIntervalMinutes,
      minNoticeMinutes: actor.type === 'customer' ? settings.minNoticeMinutes : 0,
      maxAdvanceDays: settings.maxAdvanceDays,
      now
    }, startsAt)
    if (!candidates.length) throw slotUnavailable()
    // Every move emails the customer, so an endless back and forth would be a mail bomb. Counted in
    // the transaction and per side: only real moves count, and neither side can use up the other's.
    await enforceLimit(tx, 'booking-move', `${actor.type}:${bookingId}`, 10, 24 * 3600)

    const endsAt = new Date(startsAt.getTime() + booking.durationMinutes * 60_000)
    const busyUntil = new Date(endsAt.getTime() + booking.bufferMinutes * 60_000)
    await claimSlot(tx, candidates, async (savepoint, candidate) => {
      await savepoint
        .update(bookings)
        .set({ startsAt, endsAt, busyUntil, staffId: candidate })
        .where(and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId)))
    })
    await recordHistory(tx, actor, {
      businessId,
      bookingId,
      event: 'rescheduled',
      fromStatus: booking.status,
      toStatus: booking.status,
      previousStartsAt: booking.startsAt,
      newStartsAt: startsAt
    })
    await queueBookingEmails(tx, ctx, bookingId, 'rescheduled', { actor: actor.type, previousStartsAt: booking.startsAt })
    return true
  })
  if (moved) ctx.defer(() => dispatchEmails(ctx))
}

/** The current staff member, or null (anyone) when they no longer take bookings. */
const keepStaff = (staffId: string, activeStaffIds: string[]): string | null =>
  activeStaffIds.includes(staffId) ? staffId : null
