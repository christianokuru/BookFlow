import { and, eq, inArray, isNotNull, lt, lte, or, sql } from 'drizzle-orm'
import { bookings, emailNotifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { outdatedPlanReminder, type PlanReminderPayload } from '../billing/reminders'
import { sendEmail, type SendResult } from './resend'
import type { BookingEmailPayload } from './snapshot'
import { buildPlanReminderEmail } from './templates/account'
import { buildBookingEmail } from './templates/booking'

const MAX_ATTEMPTS = 5
/** Emails claimed and sent at a time. Small claims leave little behind when a Worker is stopped. */
const BATCH_SIZE = 5
/** Longer than a send can take, so only rows of a crashed dispatcher are picked up again. */
const LEASE = sql`now() + interval '1 minute'`

type EmailRow = typeof emailNotifications.$inferSelect
type BookingState = Pick<typeof bookings.$inferSelect, 'status' | 'startsAt'>

/** Other account emails are sent inline and only recorded, so the outbox is booking emails and plan reminders. */
const isDue = and(
  inArray(emailNotifications.status, ['queued', 'sending']),
  lte(emailNotifications.nextAttemptAt, sql`now()`),
  or(isNotNull(emailNotifications.bookingId), eq(emailNotifications.template, 'owner_plan_ending'))
)

/**
 * Sends due emails of all tenants. Safe to run concurrently: rows are claimed with SKIP LOCKED
 * and no transaction stays open while talking to Resend. `failed` counts every email that
 * could not be sent in this run, including those that will be retried.
 */
export async function dispatchEmails(ctx: AppContext, opts: { limit?: number } = {}): Promise<{ sent: number, failed: number }> {
  const limit = opts.limit ?? 20
  const totals = { sent: 0, failed: 0 }
  // Rows whose final attempt crashed midway have no attempt left to record the outcome.
  await ctx.db.update(emailNotifications)
    .set({ status: 'failed', lastError: sql`coalesce(${emailNotifications.lastError}, 'Sending was interrupted')` })
    .where(and(isDue, sql`${emailNotifications.attempts} >= ${MAX_ATTEMPTS}`))

  for (let processed = 0; processed < limit;) {
    const rows = await claim(ctx, Math.min(BATCH_SIZE, limit - processed))
    if (!rows.length) break
    processed += rows.length
    const states = await loadBookingStates(ctx, rows)
    const results = await Promise.all(rows.map(row => deliver(ctx, row, row.bookingId ? states.get(row.bookingId) : undefined)))
    for (const result of results) {
      if (result === 'sent') totals.sent++
      else if (result !== 'skipped') totals.failed++
    }
  }
  return totals
}

async function claim({ db }: AppContext, count: number): Promise<EmailRow[]> {
  const due = db.select({ id: emailNotifications.id }).from(emailNotifications)
    .where(and(isDue, lt(emailNotifications.attempts, MAX_ATTEMPTS)))
    .orderBy(emailNotifications.nextAttemptAt)
    .limit(count)
    .for('update', { skipLocked: true })
  return db.update(emailNotifications)
    .set({ status: 'sending', attempts: sql`${emailNotifications.attempts} + 1`, nextAttemptAt: LEASE })
    .where(inArray(emailNotifications.id, due))
    .returning()
}

async function loadBookingStates({ db }: AppContext, rows: EmailRow[]): Promise<Map<string, BookingState>> {
  const found = await db.select({ id: bookings.id, status: bookings.status, startsAt: bookings.startsAt })
    .from(bookings).where(inArray(bookings.id, rows.flatMap(row => row.bookingId ?? [])))
  return new Map(found.map(({ id, ...state }) => [id, state]))
}

async function deliver(ctx: AppContext, row: EmailRow, booking: BookingState | undefined): Promise<SendResult['outcome']> {
  let result: SendResult
  const plan = row.template === 'owner_plan_ending' ? row.payload as unknown as PlanReminderPayload : null
  const outdated = plan ? await outdatedPlanReminder(ctx.db, row.businessId!, plan) : outdatedReason(row, booking)
  if (outdated) {
    result = { outcome: 'skipped', error: outdated }
  } else {
    try {
      const message = plan ? buildPlanReminderEmail(ctx.env, row.recipient, plan) : buildBookingEmail(ctx.env, row)
      result = await sendEmail(ctx.env, message, { idempotencyKey: row.dedupeKey, notificationId: row.id })
    } catch (error) {
      console.error('[email] Could not render', row.template, row.id, error)
      result = { outcome: 'failed', error: 'The email could not be rendered' }
    }
  }
  await record(ctx, row, result)
  return result.outcome
}

/** An email can wait in the queue while the booking changes; never announce something no longer true. */
function outdatedReason(row: EmailRow, booking: BookingState | undefined): string | null {
  if (!booking) return 'The booking no longer exists'
  if (['booking_cancelled', 'owner_booking_cancelled', 'owner_payment_received'].includes(row.template)) return null
  const payload = row.payload as unknown as BookingEmailPayload
  if (booking.status === 'cancelled') return 'The booking was cancelled before this was sent'
  if (booking.startsAt.getTime() !== Date.parse(payload.startsAt)) return 'The booking was moved before this was sent'
  if (row.template === 'booking_pending' && booking.status !== 'pending') return 'The booking was confirmed before this was sent'
  if (row.template === 'booking_reminder' && (booking.status !== 'confirmed' || booking.startsAt <= new Date())) {
    return 'The booking is no longer upcoming'
  }
  return null
}

async function record({ db }: AppContext, row: EmailRow, result: SendResult): Promise<void> {
  if (result.outcome === 'sent') {
    await db.update(emailNotifications).set({
      // A delivery webhook may already have moved the row past `sent`.
      status: sql`CASE WHEN ${emailNotifications.status} = 'sending' THEN 'sent' ELSE ${emailNotifications.status} END`,
      providerMessageId: result.messageId,
      sentAt: new Date(),
      lastError: null
    }).where(eq(emailNotifications.id, row.id))
    return
  }
  const willRetry = result.outcome === 'retry' && row.attempts < MAX_ATTEMPTS
  const status = result.outcome === 'skipped' ? 'skipped' : willRetry ? 'queued' : 'failed'
  await db.update(emailNotifications).set({
    status,
    lastError: result.error,
    // 1, 4, 16, 64 minutes: well inside the 24 hours Resend remembers idempotency keys.
    ...(willRetry && { nextAttemptAt: sql`now() + make_interval(mins => ${4 ** (row.attempts - 1)})` })
  }).where(and(
    eq(emailNotifications.id, row.id),
    // Ignore a late answer when the lease expired and another dispatcher took over.
    eq(emailNotifications.status, 'sending'),
    eq(emailNotifications.attempts, row.attempts)
  ))
}
