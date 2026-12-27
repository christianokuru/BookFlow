import { sql } from 'drizzle-orm'
import type { EmailTemplate } from '../../../shared/utils/constants'
import type { Executor } from '../../db/client'
import { bookings, businesses, businessSettings, emailNotifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { snapshotFrom, snapshotJson, type BookingEmailPayload, type BookingSnapshot } from './snapshot'

export type BookingEmailEvent = 'created' | 'confirmed' | 'cancelled' | 'rescheduled' | 'paid'

const OWNER_TEMPLATE: Partial<Record<BookingEmailEvent, EmailTemplate>> = {
  created: 'owner_new_booking',
  cancelled: 'owner_booking_cancelled',
  rescheduled: 'owner_booking_rescheduled',
  paid: 'owner_payment_received'
}

function customerTemplate(event: Exclude<BookingEmailEvent, 'paid'>, status: BookingSnapshot['status']): EmailTemplate {
  if (event === 'created') return status === 'confirmed' ? 'booking_confirmed' : 'booking_pending'
  return `booking_${event}`
}

/**
 * Queues the emails for a booking change. Call it inside the transaction that made the
 * change, after the booking row was written, then defer `dispatchEmails` once committed.
 */
export async function queueBookingEmails(
  tx: Executor,
  _ctx: AppContext,
  bookingId: string,
  event: BookingEmailEvent,
  opts: { previousStartsAt?: Date, payment?: { amountMinor: number, reference: string }, actor: 'customer' | 'member' | 'system' } = { actor: 'system' }
): Promise<void> {
  const { rows: [row] } = await tx.execute<{ businessId: string, snapshot: BookingSnapshot }>(sql`
    SELECT ${bookings.businessId} AS "businessId", ${snapshotJson} AS "snapshot"
    FROM ${snapshotFrom} WHERE ${bookings.id} = ${bookingId}`)
  if (!row) throw new Error(`Cannot queue emails: booking ${bookingId} does not exist`)

  const { businessId, snapshot } = row
  const payload: BookingEmailPayload = { ...snapshot, previousStartsAt: opts.previousStartsAt?.toISOString(), receivedMinor: opts.payment?.amountMinor }
  // A booking can move back and forth between the same times, so each move is keyed by its write time.
  const occurrence = event === 'rescheduled' ? `:${Date.parse(snapshot.updatedAt)}` : opts.payment ? `:${opts.payment.reference}` : ''
  const values = (audience: 'customer' | 'business', template: EmailTemplate, recipient: string) => ({
    businessId, bookingId, template, recipient, payload: { ...payload }, dedupeKey: `booking:${bookingId}:${event}${occurrence}:${audience}`
  })

  const emails: ReturnType<typeof values>[] = []
  // The gateway sends customers their receipt.
  if (snapshot.customerEmail && event !== 'paid') emails.push(values('customer', customerTemplate(event, snapshot.status), snapshot.customerEmail))
  const ownerTemplate = OWNER_TEMPLATE[event]
  // The business made the change itself unless the customer did, so it only hears about the latter and about money.
  if (ownerTemplate && (opts.actor === 'customer' || event === 'paid')) emails.push(values('business', ownerTemplate, snapshot.business.email))
  if (emails.length) await tx.insert(emailNotifications).values(emails).onConflictDoNothing({ target: emailNotifications.dedupeKey })
}

/** Upper bound of `reminder_hours_before` (database check). Lets the query use the starts_at index. */
const MAX_REMINDER_HOURS = 168

/**
 * Queues reminders for every tenant in one statement. The key contains the start time, so a
 * moved booking is reminded again and an unchanged one never twice.
 */
export async function queueDueReminders(db: Executor, limit = 500): Promise<number> {
  const dedupeKey = sql`'reminder:' || ${bookings.id} || ':' || floor(extract(epoch FROM ${bookings.startsAt}))::bigint`
  const result = await db.execute(sql`
    INSERT INTO ${emailNotifications} (business_id, booking_id, template, recipient, payload, dedupe_key)
    SELECT ${bookings.businessId}, ${bookings.id}, 'booking_reminder', ${bookings.customerEmail}, ${snapshotJson}, ${dedupeKey}
    FROM ${snapshotFrom}
    WHERE ${bookings.status} = 'confirmed'
      AND ${businesses.suspendedAt} IS NULL
      AND ${bookings.customerEmail} IS NOT NULL
      AND ${bookings.startsAt} > now()
      AND ${bookings.startsAt} <= now() + make_interval(hours => ${MAX_REMINDER_HOURS})
      AND ${bookings.startsAt} <= now() + make_interval(hours => ${businessSettings.reminderHoursBefore}::int)
      AND ${businessSettings.reminderHoursBefore} > 0
      -- A reminder minutes after the confirmation is noise.
      AND ${bookings.createdAt} <= now() - interval '1 hour'
      AND NOT EXISTS (SELECT 1 FROM ${emailNotifications} WHERE ${emailNotifications.dedupeKey} = ${dedupeKey})
    ORDER BY ${bookings.startsAt}
    LIMIT ${limit}
    ON CONFLICT (dedupe_key) DO NOTHING`)
  return result.rowCount ?? 0
}
