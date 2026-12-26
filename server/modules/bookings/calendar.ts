import { and, eq } from 'drizzle-orm'
import type { Tx } from '../../db/client'
import { bookings, bookingStatusHistory, businessSettings } from '../../db/schema'
import { AppError, getPgError, notFound } from '../../lib/errors'

type HistoryInsert = typeof bookingStatusHistory.$inferInsert

/** Who is making a change. Customers act through their signed link and have no account; the system reacts to payments. */
export type Actor = { type: 'customer' } | { type: 'system' } | { type: 'member', userId: string }

export const slotUnavailable = () => new AppError('SLOT_UNAVAILABLE', 'That time is no longer available. Please choose another.')

/**
 * Serialises writes that take up calendar time for one tenant, so each one sees the bookings
 * committed before it. Without it, simultaneous inserts can deadlock on the exclusion constraint.
 */
export async function lockCalendar(tx: Tx, businessId: string) {
  const [settings] = await tx.select().from(businessSettings).where(eq(businessSettings.businessId, businessId)).for('no key update')
  if (!settings) throw notFound('Business')
  return settings
}

export async function lockBooking(tx: Tx, businessId: string, bookingId: string) {
  const [booking] = await tx.select().from(bookings).where(and(eq(bookings.id, bookingId), eq(bookings.businessId, businessId))).for('update')
  if (!booking) throw notFound('Booking')
  return booking
}

export const isOverlapError = (error: unknown) => getPgError(error)?.constraint === 'bookings_no_overlap'

/**
 * Runs `write` for each candidate until the database accepts one. The exclusion constraint has the
 * final say; a savepoint keeps the transaction usable when it rejects a staff member.
 */
export async function claimSlot<T>(tx: Tx, staffIds: string[], write: (savepoint: Tx, staffId: string) => Promise<T>): Promise<T> {
  for (const staffId of staffIds) {
    try {
      return await tx.transaction(savepoint => write(savepoint, staffId))
    } catch (error) {
      if (!isOverlapError(error)) throw error
    }
  }
  throw slotUnavailable()
}

export async function recordHistory(tx: Tx, actor: Actor, entry: Omit<HistoryInsert, 'actor' | 'actorUserId'>): Promise<void> {
  await tx.insert(bookingStatusHistory).values({
    ...entry,
    actor: actor.type,
    actorUserId: actor.type === 'member' ? actor.userId : null
  })
}
