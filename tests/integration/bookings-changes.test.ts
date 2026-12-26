import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { verifyBookingToken } from '../../server/lib/crypto'
import { changeStatus, rescheduleBooking } from '../../server/modules/bookings/change'
import { createPublicBooking } from '../../server/modules/bookings/create'
import {
  cancelPublicBooking, getPublicBooking, getRescheduleAvailability, reschedulePublicBooking
} from '../../server/modules/bookings/public'
import { getBookingDetail, listBookings } from '../../server/modules/bookings/queries'
import { bookingListQuery } from '../../shared/schemas/booking'
import type { BookingStatus } from '../../shared/utils/constants'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close, flush } = createTestContext()
afterAll(async () => {
  await flush()
  await close()
})

type Seed = Awaited<ReturnType<typeof seedBusiness>>
const seed = (overrides: Parameters<typeof seedBusiness>[1] = {}) => seedBusiness(db, { planId: 'business', ...overrides })
const code = (code: string) => expect.objectContaining({ code })
const at = (time: string, days = 3) => {
  const [hour, minute] = time.split(':').map(Number)
  return DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days }).set({ hour, minute }).toUTC().toISO()!
}
const localDate = (days: number) => DateTime.now().setZone('Africa/Lagos').plus({ days }).toISODate()!

async function book(t: Seed, time = '10:00', overrides: Partial<Parameters<typeof createPublicBooking>[2]> = {}) {
  const { token, booking } = await createPublicBooking(ctx, t.business.slug, {
    serviceId: t.service.id, staffId: null, startsAt: at(time), note: null, idempotencyKey: randomUUID(),
    customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' },
    ...overrides
  })
  return { id: verifyBookingToken(token, ctx.env.bookingLinkSecret)!, token, booking }
}

const asMember = (t: Seed) => ({ type: 'member' as const, userId: t.owner.id })
const setStatus = (t: Seed, bookingId: string, status: BookingStatus, now = new Date(), reason: string | null = null) =>
  changeStatus(ctx, { businessId: t.businessId, bookingId, actor: asMember(t), status, reason, now })
const move = (t: Seed, bookingId: string, startsAt: string, staffId: string | null = null) =>
  rescheduleBooking(ctx, { businessId: t.businessId, bookingId, actor: asMember(t), startsAt: new Date(startsAt), staffId, now: new Date() })
const detail = (t: Seed, id: string, now?: Date) => getBookingDetail(ctx, { businessId: t.businessId, role: 'owner' }, id, now)
const templates = async (id: string) =>
  (await db.select().from(s.emailNotifications).where(eq(s.emailNotifications.bookingId, id))).map(e => e.template).sort()
const addStaff = async (t: Seed, name: string) =>
  (await db.insert(s.staffMembers).values({ businessId: t.businessId, name, sortOrder: 1 }).returning())[0]!

const afterStart = new Date(Date.parse(at('10:00')) + 60_000)

describe('status changes', () => {
  it('confirms, completes and corrects a booking with a full history', async () => {
    const t = await seed()
    const { id } = await book(t)
    await setStatus(t, id, 'confirmed')
    await setStatus(t, id, 'completed', afterStart)
    await setStatus(t, id, 'no_show', afterStart)
    await setStatus(t, id, 'completed', afterStart)
    const result = await detail(t, id, afterStart)
    expect(result.status).toBe('completed')
    expect(result.history.map(h => [h.fromStatus, h.toStatus])).toEqual([
      [null, 'pending'], ['pending', 'confirmed'], ['confirmed', 'completed'], ['completed', 'no_show'], ['no_show', 'completed']
    ])
    expect(await templates(id)).toEqual(['booking_confirmed', 'booking_pending', 'owner_new_booking'])
  })

  it('records outcomes only once the appointment has started', async () => {
    const t = await seed()
    const { id } = await book(t)
    await setStatus(t, id, 'confirmed')
    await expect(setStatus(t, id, 'completed')).rejects.toEqual(code('INVALID_TRANSITION'))
    await expect(setStatus(t, id, 'no_show')).rejects.toEqual(code('INVALID_TRANSITION'))
    expect((await detail(t, id)).allowedTransitions).toEqual(['cancelled'])
    expect((await detail(t, id, afterStart)).allowedTransitions).toEqual(['completed', 'cancelled', 'no_show'])
  })

  it('cancels with a reason, emails the customer and frees the slot', async () => {
    const t = await seed()
    const { id } = await book(t)
    await setStatus(t, id, 'cancelled', new Date(), 'Double shift')
    expect(await detail(t, id)).toMatchObject({
      status: 'cancelled', cancellationReason: 'Double shift', cancelledAt: expect.any(String), allowedTransitions: [], canReschedule: false
    })
    expect(await templates(id)).toContain('booking_cancelled')
    await expect(setStatus(t, id, 'confirmed')).rejects.toEqual(code('INVALID_TRANSITION'))
    await expect(book(t)).resolves.toBeDefined()
  })

  it('will not complete a no-show whose slot has been taken since', async () => {
    const t = await seed()
    const { id } = await book(t)
    await setStatus(t, id, 'confirmed')
    await setStatus(t, id, 'no_show', afterStart)
    await book(t)
    await expect(setStatus(t, id, 'completed', afterStart)).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    expect((await detail(t, id)).status).toBe('no_show')
  })

  it('applies one of two simultaneous conflicting changes', async () => {
    const t = await seed()
    const { id } = await book(t)
    const results = await Promise.allSettled([setStatus(t, id, 'cancelled'), setStatus(t, id, 'cancelled'), setStatus(t, id, 'cancelled')])
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    expect((await detail(t, id)).history).toHaveLength(2)
  })
})

describe('rescheduling', () => {
  it('moves the booking, keeps the customer and records it', async () => {
    const t = await seed({ service: { bufferMinutes: 15 } })
    const { id } = await book(t)
    const before = await detail(t, id)
    await move(t, id, at('14:00'))
    const after = await detail(t, id)
    expect(after).toMatchObject({ status: 'pending', startsAt: at('14:00'), endsAt: at('15:00'), customer: before.customer, staff: before.staff })
    expect(after.history.at(-1)).toMatchObject({ event: 'rescheduled', previousStartsAt: at('10:00'), newStartsAt: at('14:00'), actor: 'member' })
    expect(await templates(id)).toContain('booking_rescheduled')
    const [row] = await db.select().from(s.bookings).where(eq(s.bookings.id, id))
    expect(row!.busyUntil.toISOString()).toBe(at('15:15'))
    await expect(book(t)).resolves.toBeDefined()
  })

  it('may overlap its own old time', async () => {
    const t = await seed()
    const { id } = await book(t)
    await move(t, id, at('10:30'))
    expect((await detail(t, id)).startsAt).toBe(at('10:30'))
  })

  it('does nothing when the time is unchanged', async () => {
    const t = await seed()
    const { id } = await book(t)
    await move(t, id, at('10:00'))
    expect((await detail(t, id)).history).toHaveLength(1)
    expect(await templates(id)).not.toContain('booking_rescheduled')
  })

  it('rejects taken, closed and off-grid times', async () => {
    const t = await seed()
    const { id } = await book(t)
    await book(t, '12:00')
    for (const time of ['12:30', '08:00', '16:30', '14:10']) {
      await expect(move(t, id, at(time))).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    }
    expect((await detail(t, id)).startsAt).toBe(at('10:00'))
  })

  it('keeps the original terms after the service changes or is deleted', async () => {
    const t = await seed()
    const { id } = await book(t)
    await db.update(s.services).set({ durationMinutes: 120, priceMinor: 1, depositMinor: 0, deletedAt: new Date() }).where(eq(s.services.id, t.service.id))
    await move(t, id, at('16:00'))
    expect(await detail(t, id)).toMatchObject({ durationMinutes: 60, priceMinor: 5_000_000, endsAt: at('17:00') })
  })

  it('changes staff on request and only within the business', async () => {
    const [t, other] = await Promise.all([seed(), seed()])
    const bola = await addStaff(t, 'Bola')
    const { id } = await book(t, '10:00', { staffId: t.staff.id })
    await move(t, id, at('10:00'), bola.id)
    expect((await detail(t, id)).staff).toEqual({ id: bola.id, name: 'Bola' })
    await expect(move(t, id, at('11:00'), other.staff.id)).rejects.toEqual(code('NOT_FOUND'))
  })

  it('falls back to anyone free when the staff member has left', async () => {
    const t = await seed()
    const bola = await addStaff(t, 'Bola')
    const { id } = await book(t, '10:00', { staffId: t.staff.id })
    await db.update(s.staffMembers).set({ isActive: false }).where(eq(s.staffMembers.id, t.staff.id))
    await move(t, id, at('12:00'))
    expect((await detail(t, id)).staff.id).toBe(bola.id)
  })

  it('lets one of several simultaneous moves take a slot', async () => {
    const t = await seed()
    const booked = []
    for (const time of ['09:00', '10:00', '11:00', '12:00', '13:00']) booked.push(await book(t, time))
    const results = await Promise.allSettled(booked.map(b => move(t, b.id, at('15:00'))))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toEqual(code('SLOT_UNAVAILABLE'))
    const rows = await db.select().from(s.bookings).where(and(eq(s.bookings.businessId, t.businessId), eq(s.bookings.startsAt, new Date(at('15:00')))))
    expect(rows).toHaveLength(1)
  })

  it('swaps against new bookings without deadlocking', async () => {
    const t = await seed()
    const { id } = await book(t)
    const results = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => move(t, id, at('14:00'))),
      ...Array.from({ length: 6 }, () => book(t, '14:00')),
      setStatus(t, id, 'confirmed')
    ])
    for (const r of results) if (r.status === 'rejected') expect(r.reason).toEqual(code('SLOT_UNAVAILABLE'))
    const { total } = await listBookings(ctx, { businessId: t.businessId, role: 'owner' }, bookingListQuery.parse({}))
    expect(total).toBeLessThanOrEqual(2)
  })
})

describe('tenant isolation', () => {
  it('treats another business\'s booking as missing', async () => {
    const [mine, theirs] = await Promise.all([seed(), seed()])
    const { id } = await book(theirs)
    await expect(detail(mine, id)).rejects.toEqual(code('NOT_FOUND'))
    await expect(setStatus(mine, id, 'cancelled')).rejects.toEqual(code('NOT_FOUND'))
    await expect(move(mine, id, at('14:00'))).rejects.toEqual(code('NOT_FOUND'))
    const list = await listBookings(ctx, { businessId: mine.businessId, role: 'owner' }, bookingListQuery.parse({ serviceId: theirs.service.id }))
    expect(list.total).toBe(0)
    expect((await detail(theirs, id)).status).toBe('pending')
  })
})

describe('customer link', () => {
  it('shows the booking and what the customer may do', async () => {
    const t = await seed()
    const { token } = await book(t)
    expect(await getPublicBooking(ctx, token)).toMatchObject({
      status: 'pending', canCancel: true, canReschedule: true, changeWindowHours: 24, paidMinor: 0,
      business: { slug: t.business.slug, timezone: 'Africa/Lagos', logoUrl: null }
    })
  })

  it('shows the custom brand colour only while the plan includes it', async () => {
    const paid = await seed({ settings: { brandColor: '#123456' } })
    const free = await seed({ planId: 'free', settings: { brandColor: '#123456' } })
    expect((await book(paid)).booking.business.brandColor).toBe('#123456')
    expect((await book(free)).booking.business.brandColor).toBe('#a855f7')
  })

  it('rejects tampered, foreign and malformed tokens', async () => {
    const t = await seed()
    const [first, second] = [await book(t), await book(t, '12:00')]
    const [, signature] = first.token.split('.')
    const forged = [
      `${second.id}.${signature}`, `${first.id}.${'A'.repeat(43)}`, `${first.token}x`, first.id, `${randomUUID()}.${signature}`, '', 'nonsense'
    ]
    for (const token of forged) {
      await expect(getPublicBooking(ctx, token)).rejects.toEqual(code('NOT_FOUND'))
      await expect(cancelPublicBooking(ctx, token, null)).rejects.toEqual(code('NOT_FOUND'))
      await expect(reschedulePublicBooking(ctx, token, new Date(at('15:00')))).rejects.toEqual(code('NOT_FOUND'))
      await expect(getRescheduleAvailability(ctx, token, { from: localDate(1), to: localDate(2) })).rejects.toEqual(code('NOT_FOUND'))
    }
  })

  it('cancels a pending booking and tells the business', async () => {
    const t = await seed()
    const { id, token } = await book(t)
    expect(await cancelPublicBooking(ctx, token, 'Changed plans')).toMatchObject({ status: 'cancelled', canCancel: false, canReschedule: false })
    expect((await detail(t, id)).history.at(-1)).toMatchObject({ actor: 'customer', note: 'Changed plans' })
    expect(await templates(id)).toEqual(expect.arrayContaining(['booking_cancelled', 'owner_booking_cancelled']))
    await expect(cancelPublicBooking(ctx, token, null)).rejects.toEqual(code('INVALID_TRANSITION'))
  })

  it('reschedules with the same person, including times next to the current one', async () => {
    const t = await seed()
    await addStaff(t, 'Bola')
    const { token } = await book(t, '10:00', { staffId: t.staff.id })
    await book(t, '12:00', { staffId: t.staff.id })
    const { days } = await getRescheduleAvailability(ctx, token, { from: localDate(3), to: localDate(3) })
    const offered = days[0]!.slots.map(slot => slot.startsAt)
    expect(offered).toContain(at('10:30'))
    expect(offered).not.toContain(at('12:00'))
    await expect(reschedulePublicBooking(ctx, token, new Date(at('12:00')))).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    expect(await reschedulePublicBooking(ctx, token, new Date(at('10:30')))).toMatchObject({ startsAt: at('10:30'), staffName: 'Ada' })
  })

  it('applies minimum notice to the new time', async () => {
    const t = await seed()
    const { token } = await book(t)
    await db.update(s.businessSettings).set({ minNoticeMinutes: 2 * 1440 }).where(eq(s.businessSettings.businessId, t.businessId))
    await expect(reschedulePublicBooking(ctx, token, new Date(at('10:00', 1)))).rejects.toEqual(code('SLOT_UNAVAILABLE'))
  })

  it('closes at the change window, for pending bookings too', async () => {
    const t = await seed({ settings: { changeWindowHours: 48 } })
    const { token } = await book(t)
    const late = new Date(Date.parse(at('10:00')) - 47 * 3_600_000)
    expect(await getPublicBooking(ctx, token, late)).toMatchObject({ status: 'pending', canCancel: false, canReschedule: false })
    await expect(cancelPublicBooking(ctx, token, null, late)).rejects.toEqual(code('CHANGE_WINDOW_PASSED'))
    await expect(reschedulePublicBooking(ctx, token, new Date(at('15:00')), late)).rejects.toEqual(code('CHANGE_WINDOW_PASSED'))
    await expect(getRescheduleAvailability(ctx, token, { from: localDate(3), to: localDate(3) }, late)).rejects.toEqual(code('CHANGE_WINDOW_PASSED'))
  })

  it('honours the business\'s switches', async () => {
    const t = await seed({ settings: { allowCustomerCancel: false, allowCustomerReschedule: false } })
    const { token } = await book(t)
    await expect(cancelPublicBooking(ctx, token, null)).rejects.toEqual(code('FORBIDDEN'))
    await expect(reschedulePublicBooking(ctx, token, new Date(at('15:00')))).rejects.toEqual(code('FORBIDDEN'))
  })
})

describe('listing', () => {
  const list = (t: Seed, query: Record<string, unknown> = {}, role: 'owner' | 'staff' = 'owner') =>
    listBookings(ctx, { businessId: t.businessId, role }, bookingListQuery.parse(query))

  it('filters, sorts, searches and paginates', async () => {
    const t = await seed()
    const ada = await book(t, '10:00', { customer: { name: 'Ada 100%', email: 'ada@list.local', phone: '0803 555 0001' } })
    const uche = await book(t, '12:00', { customer: { name: 'Uche_B', email: 'uche@list.local', phone: '08035550002' } })
    await setStatus(t, uche.id, 'confirmed')
    const ids = async (query: Record<string, unknown>) => (await list(t, query)).items.map(b => b.id)

    expect(await ids({})).toEqual([ada.id, uche.id])
    expect(await ids({ sort: 'starts_desc' })).toEqual([uche.id, ada.id])
    expect(await ids({ sort: 'created_desc' })).toEqual([uche.id, ada.id])
    expect(await ids({ status: 'confirmed' })).toEqual([uche.id])
    expect(await ids({ search: 'UCHE@list' })).toEqual([uche.id])
    expect(await ids({ search: ada.booking.reference.toLowerCase() })).toEqual([ada.id])
    expect(await ids({ search: '%' })).toEqual([ada.id])
    expect(await ids({ search: '_' })).toEqual([uche.id])
    expect(await ids({ search: '08035550001' })).toEqual([ada.id])
    expect(await ids({ staffId: t.staff.id, serviceId: t.service.id })).toHaveLength(2)
    expect(await ids({ staffId: randomUUID() })).toEqual([])
    const customerId = (await detail(t, ada.id)).customer.id
    expect(await ids({ customerId })).toEqual([ada.id])
    expect(await list(t, { page: 2, pageSize: 1 })).toMatchObject({ total: 2, page: 2, pageSize: 1, items: [{ id: uche.id }] })
  })

  it('reads date filters on the business calendar', async () => {
    // 23:30 in Los Angeles is already the next day in UTC.
    const zone = 'America/Los_Angeles'
    const t = await seed({ business: { timezone: zone } })
    await db.update(s.businessHours).set({ opensAt: 0, closesAt: 1440 }).where(eq(s.businessHours.businessId, t.businessId))
    const day = DateTime.now().setZone(zone).startOf('day').plus({ days: 3 })
    await db.update(s.services).set({ durationMinutes: 30 }).where(eq(s.services.id, t.service.id))
    await book(t, '10:00', { startsAt: day.set({ hour: 23, minute: 30 }).toUTC().toISO()! })
    const date = day.toISODate()!
    const next = day.plus({ days: 1 }).toISODate()!
    expect((await list(t, { from: date, to: date })).total).toBe(1)
    expect((await list(t, { from: next })).total).toBe(0)
    expect((await list(t, { to: day.minus({ days: 1 }).toISODate() })).total).toBe(0)
  })

  it('hides payment data from roles without payments:read', async () => {
    const t = await seed()
    const { id } = await book(t)
    expect((await list(t)).items[0]!.paymentStatus).toBe('unpaid')
    expect((await list(t, {}, 'staff')).items[0]!.paymentStatus).toBeNull()
    expect(await getBookingDetail(ctx, { businessId: t.businessId, role: 'staff' }, id)).toMatchObject({ payment: null, paymentStatus: null })
  })
})
