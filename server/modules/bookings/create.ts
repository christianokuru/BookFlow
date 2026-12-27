import { and, eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import type { z } from 'zod'
import type { dashboardBookingInput, publicBookingInput } from '../../../shared/schemas/booking'
import type { BookingDetailDto, CreatedBookingDto } from '../../../shared/types/api'
import type { Role } from '../../../shared/utils/constants'
import { activeDeposit } from '../../../shared/utils/payments'
import type { Tx } from '../../db/client'
import { bookings, customers } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { createBookingReference, createBookingToken } from '../../lib/crypto'
import { AppError, notFound } from '../../lib/errors'
import {
  bookingClosed, findBookableService, findBusinessById, findBusinessBySlug, forStaff, loadOccupancy, loadSchedule
} from '../availability/service'
import { findFreeStaff, type Schedule } from '../availability/slots'
import { assertWithinLimit } from '../billing/limits'
import { assertNotSuspended } from '../business/suspension'
import { findOrCreateCustomer } from '../customers/service'
import { dispatchEmails } from '../notifications/dispatch'
import { queueBookingEmails } from '../notifications/outbox'
import { createPaymentForBooking } from '../payments/service'
import { claimSlot, lockCalendar, recordHistory, slotUnavailable, type Actor } from './calendar'
import { initialStatus } from './policy'
import { getBookingDetail } from './queries'
import { getPublicBooking } from './public'

interface Contact { name: string, email: string | null, phone: string | null }

interface NewBooking {
  business: { id: string, timezone: string, currency: string }
  source: 'public' | 'dashboard'
  actor: Actor
  serviceId: string
  staffId: string | null
  startsAt: Date
  customer: Contact | { id: string }
  note: string | null
  idempotencyKey: string
  now: Date
}

export async function createPublicBooking(
  ctx: AppContext, slug: string, input: z.output<typeof publicBookingInput>, now = new Date()
): Promise<CreatedBookingDto> {
  const { business } = await findBusinessBySlug(ctx.db, slug)
  const bookingId = await createBooking(ctx, {
    business,
    source: 'public',
    actor: { type: 'customer' },
    serviceId: input.serviceId,
    staffId: input.staffId,
    startsAt: new Date(input.startsAt),
    customer: input.customer,
    note: input.note,
    idempotencyKey: input.idempotencyKey,
    now
  })
  const token = createBookingToken(bookingId, ctx.env.bookingLinkSecret)
  return { token, booking: await getPublicBooking(ctx, token, now) }
}

export async function createDashboardBooking(
  ctx: AppContext,
  member: { businessId: string, userId: string, role: Role },
  input: z.output<typeof dashboardBookingInput>,
  now = new Date()
): Promise<BookingDetailDto> {
  const customer = input.customerId ? { id: input.customerId } : input.customer
  if (!customer) throw new AppError('VALIDATION_FAILED', 'Choose a customer or enter their details.')
  const { business } = await findBusinessById(ctx.db, member.businessId)
  assertNotSuspended(business)
  const bookingId = await createBooking(ctx, {
    business,
    source: 'dashboard',
    actor: { type: 'member', userId: member.userId },
    serviceId: input.serviceId,
    staffId: input.staffId,
    startsAt: new Date(input.startsAt),
    customer,
    note: input.note,
    idempotencyKey: input.idempotencyKey,
    now
  })
  return getBookingDetail(ctx, member, bookingId, now)
}

async function createBooking(ctx: AppContext, input: NewBooking): Promise<string> {
  const replayed = await findReplay(ctx, input)
  if (replayed) return replayed

  const date = DateTime.fromJSDate(input.startsAt, { zone: input.business.timezone }).toISODate()!
  const schedule = forStaff(await loadSchedule(ctx.db, input.business.id, { from: date, to: date }), input.staffId)

  let bookingId: string
  try {
    bookingId = await ctx.db.transaction(tx => insertBooking(tx, ctx, input, schedule, date))
  } catch (error) {
    // The same submission sent twice at once: the loser fails on the winner's booking, so return that.
    const winner = await findReplay(ctx, input)
    if (winner) return winner
    throw error
  }
  ctx.defer(() => dispatchEmails(ctx))
  return bookingId
}

async function insertBooking(tx: Tx, ctx: AppContext, input: NewBooking, schedule: Schedule, date: string): Promise<string> {
  const { business, source, startsAt, now } = input
  const isPublic = source === 'public'
  const settings = await lockCalendar(tx, business.id)
  if (isPublic && !settings.bookingEnabled) throw bookingClosed()
  const service = await findBookableService(tx, business.id, input.serviceId)
  await assertPlanAllows(tx, business.id, isPublic)

  const occupancy = await loadOccupancy(tx, business, { from: date, to: date }, service)
  const candidates = findFreeStaff({
    ...schedule,
    ...occupancy,
    timezone: business.timezone,
    durationMinutes: service.durationMinutes,
    bufferMinutes: service.bufferMinutes,
    slotIntervalMinutes: settings.slotIntervalMinutes,
    minNoticeMinutes: isPublic ? settings.minNoticeMinutes : 0,
    maxAdvanceDays: settings.maxAdvanceDays,
    now
  }, startsAt)
  if (!candidates.length) throw slotUnavailable()

  const customer = await resolveCustomer(tx, business.id, input.customer)
  const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60_000)
  const depositMinor = activeDeposit(service.depositMinor)
  const status = initialStatus(source, settings.autoConfirm, depositMinor)

  const bookingId = await claimSlot(tx, candidates, async (savepoint, staffId) => {
    const [row] = await savepoint.insert(bookings).values({
      businessId: business.id,
      reference: createBookingReference(),
      serviceId: service.id,
      staffId,
      customerId: customer.id,
      status,
      source,
      startsAt,
      endsAt,
      busyUntil: new Date(endsAt.getTime() + service.bufferMinutes * 60_000),
      serviceName: service.name,
      durationMinutes: service.durationMinutes,
      bufferMinutes: service.bufferMinutes,
      priceMinor: service.priceMinor,
      depositMinor,
      currency: business.currency,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      customerNote: input.note,
      idempotencyKey: input.idempotencyKey
    }).returning({ id: bookings.id })
    return row!.id
  })

  await createPaymentForBooking(tx, {
    businessId: business.id,
    bookingId,
    currency: business.currency,
    amountMinor: service.priceMinor,
    depositMinor
  })
  await recordHistory(tx, input.actor, { businessId: business.id, bookingId, event: 'created', toStatus: status, newStartsAt: startsAt })
  await queueBookingEmails(tx, ctx, bookingId, 'created', { actor: input.actor.type })
  return bookingId
}

/** Finds the booking an earlier attempt with this key created. */
async function findReplay(ctx: AppContext, input: NewBooking): Promise<string | null> {
  const [existing] = await ctx.db
    .select({ id: bookings.id, email: bookings.customerEmail })
    .from(bookings)
    .where(and(eq(bookings.businessId, input.business.id), eq(bookings.idempotencyKey, input.idempotencyKey)))
  if (!existing) return null
  // The response carries a management link, so an anonymous caller must match the original customer.
  if (input.source === 'public' && 'email' in input.customer && existing.email?.toLowerCase() !== input.customer.email?.toLowerCase()) {
    throw new AppError('CONFLICT', 'This booking was already submitted. Please start again.')
  }
  return existing.id
}

/** Customers should not learn about the business's subscription. */
async function assertPlanAllows(tx: Tx, businessId: string, isPublic: boolean): Promise<void> {
  try {
    await assertWithinLimit(tx, businessId, 'bookings')
  } catch (error) {
    if (isPublic && error instanceof AppError && error.code === 'PLAN_LIMIT_REACHED') throw bookingClosed()
    throw error
  }
}

async function resolveCustomer(tx: Tx, businessId: string, customer: NewBooking['customer']): Promise<Contact & { id: string }> {
  if ('id' in customer) {
    const [row] = await tx
      .select({ id: customers.id, name: customers.name, email: customers.email, phone: customers.phone })
      .from(customers)
      .where(and(eq(customers.id, customer.id), eq(customers.businessId, businessId)))
    if (!row) throw notFound('Customer')
    return row
  }
  const { id } = await findOrCreateCustomer(tx, businessId, customer)
  return { ...customer, id }
}
