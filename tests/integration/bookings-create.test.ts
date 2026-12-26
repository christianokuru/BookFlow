import { randomUUID } from 'node:crypto'
import { count, eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { createDashboardBooking, createPublicBooking } from '../../server/modules/bookings/create'
import { getBookingDetail } from '../../server/modules/bookings/queries'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close, flush } = createTestContext()
afterAll(async () => {
  await flush()
  await close()
})

type Seed = Awaited<ReturnType<typeof seedBusiness>>
const seed = (overrides: Parameters<typeof seedBusiness>[1] = {}) => seedBusiness(db, { planId: 'business', ...overrides })
const code = (code: string) => expect.objectContaining({ code })

/** A local time in Lagos, `days` from today. */
const at = (time: string, days = 1) => {
  const [hour, minute] = time.split(':').map(Number)
  return DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days }).set({ hour, minute }).toUTC().toISO()!
}

const publicInput = (t: Seed, overrides: Partial<Parameters<typeof createPublicBooking>[2]> = {}) => ({
  serviceId: t.service.id,
  staffId: null,
  startsAt: at('10:00'),
  customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' },
  note: null,
  idempotencyKey: randomUUID(),
  ...overrides
})
const book = (t: Seed, overrides: Parameters<typeof publicInput>[1] = {}, now?: Date) =>
  createPublicBooking(ctx, t.business.slug, publicInput(t, overrides), now)

const member = (t: Seed, role: 'owner' | 'admin' | 'staff' = 'owner') => ({ businessId: t.businessId, userId: t.owner.id, role })
const bookAsMember = (t: Seed, overrides: Partial<Parameters<typeof createDashboardBooking>[2]> = {}, now?: Date) =>
  createDashboardBooking(ctx, member(t), {
    serviceId: t.service.id,
    staffId: null,
    startsAt: at('10:00'),
    customer: { name: 'Walk In', email: null, phone: '08099999999' },
    note: null,
    idempotencyKey: randomUUID(),
    ...overrides
  }, now)

const addStaff = async (t: Seed, name: string, isActive = true) => {
  const [row] = await db.insert(s.staffMembers).values({ businessId: t.businessId, name, isActive, sortOrder: 1 }).returning()
  return row!
}
const bookingsOf = (t: Seed) => db.select().from(s.bookings).where(eq(s.bookings.businessId, t.businessId))
const countRows = async (table: typeof s.customers | typeof s.payments | typeof s.emailNotifications, t: Seed) =>
  (await db.select({ value: count() }).from(table).where(eq(table.businessId, t.businessId)))[0]!.value

/** Every rejection must be the expected business error, never a deadlock or a raw database error. */
function outcomes(results: PromiseSettledResult<unknown>[]) {
  const rejected = results.filter(r => r.status === 'rejected').map(r => (r.reason as { code?: string }).code)
  return { created: results.length - rejected.length, rejectedWith: [...new Set(rejected)] }
}

function expectNoOverlap(rows: (typeof s.bookings.$inferSelect)[]) {
  for (const a of rows) {
    for (const b of rows) {
      if (a.id < b.id && a.staffId === b.staffId) expect(a.startsAt < b.busyUntil && b.startsAt < a.busyUntil).toBe(false)
    }
  }
}

describe('public booking', () => {
  it('stores price, payment, customer, history and emails from server-side data', async () => {
    const t = await seed({ service: { bufferMinutes: 15 }, settings: { autoConfirm: true } })
    const { token, booking } = await book(t, { note: 'Soft glam' })
    expect(token).toContain('.')
    expect(booking).toMatchObject({
      status: 'pending', priceMinor: 5_000_000, depositMinor: 2_000_000, outstandingMinor: 5_000_000, paidMinor: 0,
      serviceName: 'Bridal makeup', staffName: 'Ada', customerNote: 'Soft glam', startsAt: at('10:00')
    })

    const [row] = await bookingsOf(t)
    expect(row).toMatchObject({ source: 'public', currency: 'NGN', reference: expect.stringMatching(/^BF-/) })
    expect(row!.endsAt.getTime() - row!.startsAt.getTime()).toBe(60 * 60_000)
    expect(row!.busyUntil.getTime() - row!.startsAt.getTime()).toBe(75 * 60_000)
    expect(await countRows(s.customers, t)).toBe(1)
    expect(await countRows(s.payments, t)).toBe(1)
    expect(await countRows(s.emailNotifications, t)).toBe(2)

    const detail = await getBookingDetail(ctx, member(t), row!.id)
    expect(detail.history).toEqual([expect.objectContaining({ event: 'created', toStatus: 'pending', actor: 'customer', actorName: null })])
    expect(detail.payment).toMatchObject({ status: 'unpaid', amountMinor: 5_000_000 })
  })

  it('confirms automatically when allowed and no deposit is due', async () => {
    const t = await seed({ service: { depositMinor: 0 }, settings: { autoConfirm: true } })
    expect((await book(t)).booking.status).toBe('confirmed')
  })

  it('rejects times that are not offered', async () => {
    const t = await seed({ settings: { minNoticeMinutes: 24 * 60, maxAdvanceDays: 7 } })
    for (const startsAt of [at('08:00'), at('16:30'), at('10:07'), at('10:00', -1), at('10:00', 9)]) {
      await expect(book(t, { startsAt })).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    }
    const justBefore = new Date(Date.parse(at('10:00', 3)) - 23 * 3_600_000)
    await expect(book(t, { startsAt: at('10:00', 3) }, justBefore)).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    expect(await bookingsOf(t)).toEqual([])
    expect(await countRows(s.customers, t)).toBe(0)
  })

  it('respects blocked periods and exceptions', async () => {
    const t = await seed()
    await db.insert(s.blockedPeriods).values({ businessId: t.businessId, startsAt: new Date(at('10:30')), endsAt: new Date(at('11:00')) })
    await db.insert(s.availabilityExceptions).values({ businessId: t.businessId, date: at('12:00', 2).slice(0, 10), kind: 'closed' })
    await expect(book(t)).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    await expect(book(t, { startsAt: at('10:00', 2) })).rejects.toEqual(code('SLOT_UNAVAILABLE'))
    await expect(book(t, { startsAt: at('11:00') })).resolves.toBeDefined()
  })

  it('is closed when online booking is off, and for unknown, inactive or deleted services', async () => {
    const closed = await seed({ settings: { bookingEnabled: false } })
    await expect(book(closed)).rejects.toEqual(code('BOOKING_CLOSED'))
    await expect(bookAsMember(closed)).resolves.toMatchObject({ status: 'confirmed' })

    const inactive = await seed({ service: { isActive: false } })
    await expect(book(inactive)).rejects.toEqual(code('NOT_FOUND'))
    const deleted = await seed({ service: { deletedAt: new Date() } })
    await expect(book(deleted)).rejects.toEqual(code('NOT_FOUND'))
    await expect(createPublicBooking(ctx, 'no-such-business', publicInput(inactive))).rejects.toEqual(code('NOT_FOUND'))
  })

  it('hides the plan limit from customers but not from the business', async () => {
    const t = await seed({ planId: 'free' })
    const [customer] = await db.insert(s.customers).values({ businessId: t.businessId, name: 'Old', phone: '0800000000' }).returning()
    const start = Date.parse(at('10:00', -100))
    await db.insert(s.bookings).values(Array.from({ length: 30 }, (_, i) => {
      const startsAt = new Date(start + i * 86_400_000)
      const endsAt = new Date(startsAt.getTime() + 3_600_000)
      return {
        businessId: t.businessId, reference: `T-${randomUUID()}`, serviceId: t.service.id, staffId: t.staff.id, customerId: customer!.id,
        status: 'completed' as const, source: 'dashboard' as const, startsAt, endsAt, busyUntil: endsAt, serviceName: 'x',
        durationMinutes: 60, bufferMinutes: 0, priceMinor: 0, depositMinor: 0, currency: 'NGN', customerName: 'Old'
      }
    }))
    const error = await book(t).catch(e => e)
    expect(error).toMatchObject({ code: 'BOOKING_CLOSED' })
    expect(error.message).not.toMatch(/plan|limit|upgrade/i)
    await expect(bookAsMember(t)).rejects.toEqual(code('PLAN_LIMIT_REACHED'))
  })
})

describe('tenant isolation', () => {
  it('rejects service, staff and customer ids of another business', async () => {
    const [a, b] = await Promise.all([seed(), seed()])
    const [foreign] = await db.insert(s.customers).values({ businessId: b.businessId, name: 'Theirs', phone: '0801111111' }).returning()

    await expect(book(a, { serviceId: b.service.id })).rejects.toEqual(code('NOT_FOUND'))
    await expect(book(a, { staffId: b.staff.id })).rejects.toEqual(code('NOT_FOUND'))
    await expect(bookAsMember(a, { serviceId: b.service.id })).rejects.toEqual(code('NOT_FOUND'))
    await expect(bookAsMember(a, { staffId: b.staff.id })).rejects.toEqual(code('NOT_FOUND'))
    await expect(bookAsMember(a, { customer: undefined, customerId: foreign!.id })).rejects.toEqual(code('NOT_FOUND'))
    expect(await bookingsOf(a)).toEqual([])
    expect(await bookingsOf(b)).toEqual([])
  })

  it('does not offer inactive staff', async () => {
    const t = await seed()
    const inactive = await addStaff(t, 'Gone', false)
    await expect(book(t, { staffId: inactive.id })).rejects.toEqual(code('NOT_FOUND'))
  })
})

describe('dashboard booking', () => {
  it('is confirmed, ignores minimum notice and can reuse a customer', async () => {
    const t = await seed({ settings: { minNoticeMinutes: 43_200 } })
    const [customer] = await db.insert(s.customers).values({ businessId: t.businessId, name: 'Regular', email: 'reg@test.local' }).returning()
    const detail = await bookAsMember(t, { customer: undefined, customerId: customer!.id })
    expect(detail).toMatchObject({
      status: 'confirmed', source: 'dashboard', customer: { id: customer!.id, name: 'Regular', email: 'reg@test.local' },
      allowedTransitions: ['cancelled'], canReschedule: true
    })
    expect(detail.history[0]).toMatchObject({ actor: 'member', actorName: 'Ada Owner' })
  })
})

describe('staff selection', () => {
  it('gives an open request to whoever has the fewest bookings that day', async () => {
    const t = await seed()
    const bola = await addStaff(t, 'Bola')
    await book(t, { staffId: t.staff.id, startsAt: at('09:00') })
    await book(t, { startsAt: at('14:00') })
    const rows = await bookingsOf(t)
    expect(rows.find(r => r.startsAt.toISOString() === at('14:00'))!.staffId).toBe(bola.id)
  })

  it('moves on to the next free person when the database rejects the first', async () => {
    const t = await seed()
    const bola = await addStaff(t, 'Bola')
    const [customer] = await db.insert(s.customers).values({ businessId: t.businessId, name: 'Direct', phone: '0802222222' }).returning()
    const startsAt = new Date(at('10:00'))
    const endsAt = new Date(at('11:00'))
    // A write that bypasses the calendar lock and is still uncommitted while the booking picks its staff.
    let pending!: Promise<unknown>
    await db.transaction(async (tx) => {
      await tx.insert(s.bookings).values({
        businessId: t.businessId, reference: `T-${randomUUID()}`, serviceId: t.service.id, staffId: t.staff.id, customerId: customer!.id,
        status: 'confirmed', source: 'dashboard', startsAt, endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 60,
        bufferMinutes: 0, priceMinor: 0, depositMinor: 0, currency: 'NGN', customerName: 'Direct'
      })
      pending = book(t)
      await new Promise(resolve => setTimeout(resolve, 500))
    })
    await expect(pending).resolves.toMatchObject({ booking: { staffName: 'Bola' } })
    const rows = await bookingsOf(t)
    expect(rows.map(r => r.staffId).sort()).toEqual([t.staff.id, bola.id].sort())
    expect(await countRows(s.payments, t)).toBe(1)
  })
})

describe('idempotency', () => {
  it('returns the original booking for a retried submit', async () => {
    const t = await seed()
    const input = publicInput(t)
    const first = await createPublicBooking(ctx, t.business.slug, input)
    const second = await createPublicBooking(ctx, t.business.slug, input)
    expect(second).toEqual(first)
    expect(await bookingsOf(t)).toHaveLength(1)
    expect(await countRows(s.payments, t)).toBe(1)
    expect(await countRows(s.emailNotifications, t)).toBe(2)
  })

  it('returns one booking for the same submit sent many times at once', async () => {
    const t = await seed()
    await addStaff(t, 'Bola')
    const input = publicInput(t)
    const results = await Promise.all(Array.from({ length: 8 }, () => createPublicBooking(ctx, t.business.slug, input)))
    expect(new Set(results.map(r => r.token)).size).toBe(1)
    expect(await bookingsOf(t)).toHaveLength(1)
  })

  it('does not hand a booking to someone with a different email', async () => {
    const t = await seed()
    const input = publicInput(t)
    await createPublicBooking(ctx, t.business.slug, input)
    const other = { ...input, customer: { ...input.customer, email: 'intruder@test.local' } }
    await expect(createPublicBooking(ctx, t.business.slug, other)).rejects.toEqual(code('CONFLICT'))
  })

  it('scopes keys to the business and replays for members', async () => {
    const [a, b] = await Promise.all([seed(), seed()])
    const idempotencyKey = randomUUID()
    const first = await bookAsMember(a, { idempotencyKey })
    expect((await bookAsMember(a, { idempotencyKey })).id).toBe(first.id)
    expect((await bookAsMember(b, { idempotencyKey })).id).not.toBe(first.id)
  })
})

describe('concurrency', () => {
  const attempts = (n: number, run: (i: number) => Promise<unknown>) => Promise.allSettled(Array.from({ length: n }, (_, i) => run(i)))

  it('books one slot once when 20 customers submit simultaneously', async () => {
    const t = await seed()
    expect(outcomes(await attempts(20, () => book(t)))).toEqual({ created: 1, rejectedWith: ['SLOT_UNAVAILABLE'] })
    expect(await bookingsOf(t)).toHaveLength(1)
    expect(await countRows(s.customers, t)).toBe(1)
  })

  it('books it twice with two staff members', async () => {
    const t = await seed()
    await addStaff(t, 'Bola')
    expect(outcomes(await attempts(20, () => book(t)))).toEqual({ created: 2, rejectedWith: ['SLOT_UNAVAILABLE'] })
    expect(new Set((await bookingsOf(t)).map(r => r.staffId)).size).toBe(2)
  })

  it('mixes public and dashboard bookings safely', async () => {
    const t = await seed()
    const results = await attempts(12, i => i % 2 ? book(t) : bookAsMember(t))
    expect(outcomes(results)).toEqual({ created: 1, rejectedWith: ['SLOT_UNAVAILABLE'] })
  })

  it('never overlaps different start times, durations and buffers', async () => {
    const t = await seed({ service: { durationMinutes: 60, bufferMinutes: 20 }, settings: { slotIntervalMinutes: 15 } })
    const [short] = await db.insert(s.services).values({ businessId: t.businessId, name: 'Trim', priceMinor: 100, durationMinutes: 30, bufferMinutes: 10 }).returning()
    const starts = ['10:00', '10:15', '10:30', '10:45', '11:00', '11:15']
    const results = await attempts(18, i => book(t, { startsAt: at(starts[i % 6]!), serviceId: i % 3 ? t.service.id : short!.id }))
    const { created, rejectedWith } = outcomes(results)
    expect(created).toBeGreaterThanOrEqual(1)
    expect(rejectedWith).toEqual(['SLOT_UNAVAILABLE'])
    const rows = await bookingsOf(t)
    expect(rows).toHaveLength(created)
    expectNoOverlap(rows)
  })

  it('does not let simultaneous bookings exceed the plan', async () => {
    const t = await seed()
    await db.insert(s.plans).values({
      id: `tiny-${t.businessId}`, name: 'Tiny', tagline: '', priceMinor: 0, maxBookingsPerMonth: 3, sortOrder: 9,
      features: { removeBranding: false, customBrandColor: false, teamMembers: false }
    })
    await db.update(s.subscriptions).set({ planId: `tiny-${t.businessId}` }).where(eq(s.subscriptions.businessId, t.businessId))
    const results = await attempts(8, i => book(t, { startsAt: at(`${9 + i}:00`) }))
    expect(outcomes(results)).toEqual({ created: 3, rejectedWith: ['BOOKING_CLOSED'] })
  })
})
