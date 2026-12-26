import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { getDashboardAvailability, getPublicAvailability } from '../../server/modules/availability/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

const now = new Date('2030-01-06T08:00:00Z')
const MONDAY = '2030-01-07'
const code = (code: string) => expect.objectContaining({ code })
const lagos = (local: string) => DateTime.fromISO(local, { zone: 'Africa/Lagos' }).toJSDate()
const toTimes = (days: { slots: { startsAt: string }[] }[]) =>
  days.flatMap(d => d.slots.map(slot => DateTime.fromISO(slot.startsAt, { zone: 'Africa/Lagos' }).toFormat('HH:mm')))

type Seed = Awaited<ReturnType<typeof seedBusiness>>
const query = (t: Seed, overrides: { staffId?: string, serviceId?: string } = {}) =>
  ({ serviceId: t.service.id, from: MONDAY, to: MONDAY, ...overrides })
const times = async (t: Seed, overrides?: Parameters<typeof query>[1]) =>
  toTimes((await getPublicAvailability(ctx, t.business.slug, query(t, overrides), now)).days)

async function insertBooking(t: Seed, from: string, to: string, status: 'confirmed' | 'cancelled' | 'no_show', staffId = t.staff.id) {
  const [customer] = await db.insert(s.customers).values({ businessId: t.businessId, name: 'C', phone: '0800000000' }).returning()
  const [startsAt, endsAt] = [lagos(from), lagos(to)]
  await db.insert(s.bookings).values({
    businessId: t.businessId, reference: `T-${randomUUID()}`, serviceId: t.service.id, staffId, customerId: customer!.id, status,
    source: 'dashboard', startsAt, endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 60, bufferMinutes: 0,
    priceMinor: 0, depositMinor: 0, currency: 'NGN', customerName: 'C'
  })
}

describe('public availability', () => {
  it('combines hours, breaks, exceptions, blocked periods and bookings from the database', async () => {
    const t = await seedBusiness(db, { settings: { slotIntervalMinutes: 60 } })
    const { businessId } = t
    expect(await times(t)).toEqual(['09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'])

    await db.insert(s.businessBreaks).values({ businessId, weekday: 1, startsAt: 780, endsAt: 840 })
    await db.insert(s.blockedPeriods).values({ businessId, startsAt: lagos(`${MONDAY}T15:00`), endsAt: lagos(`${MONDAY}T16:00`) })
    await insertBooking(t, `${MONDAY}T10:00`, `${MONDAY}T11:00`, 'confirmed')
    await insertBooking(t, `${MONDAY}T11:00`, `${MONDAY}T12:00`, 'cancelled')
    await insertBooking(t, `${MONDAY}T12:00`, `${MONDAY}T13:00`, 'no_show')
    expect(await times(t)).toEqual(['09:00', '11:00', '12:00', '14:00', '16:00'])

    await db.insert(s.availabilityExceptions).values({ businessId, date: MONDAY, kind: 'custom_hours', opensAt: 660, closesAt: 900 })
    expect(await times(t)).toEqual(['11:00', '12:00', '14:00'])
  })

  it('sees a booking that started the day before', async () => {
    const t = await seedBusiness(db, { settings: { slotIntervalMinutes: 60 } })
    await insertBooking(t, '2030-01-06T20:00', `${MONDAY}T15:00`, 'confirmed')
    expect(await times(t)).toEqual(['15:00', '16:00'])
  })

  it('is not affected by other businesses', async () => {
    const [t, other] = await Promise.all([seedBusiness(db), seedBusiness(db)])
    const before = await times(t)
    await insertBooking(other, `${MONDAY}T09:00`, `${MONDAY}T17:00`, 'confirmed')
    await db.insert(s.blockedPeriods).values({ businessId: other.businessId, startsAt: lagos(`${MONDAY}T00:00`), endsAt: lagos('2030-01-08T00:00') })
    expect(await times(t)).toEqual(before)
    await expect(times(t, { staffId: other.staff.id })).rejects.toEqual(code('NOT_FOUND'))
    await expect(times(t, { serviceId: other.service.id })).rejects.toEqual(code('NOT_FOUND'))
  })

  it('narrows to the requested staff member and ignores inactive ones', async () => {
    const t = await seedBusiness(db, { settings: { slotIntervalMinutes: 60 } })
    const [bola, gone] = await db.insert(s.staffMembers).values([
      { businessId: t.businessId, name: 'Bola' }, { businessId: t.businessId, name: 'Gone', isActive: false }
    ]).returning()
    await insertBooking(t, `${MONDAY}T09:00`, `${MONDAY}T16:00`, 'confirmed')
    expect(await times(t)).toHaveLength(8)
    expect(await times(t, { staffId: t.staff.id })).toEqual(['16:00'])
    expect(await times(t, { staffId: bola!.id })).toHaveLength(8)
    await expect(times(t, { staffId: gone!.id })).rejects.toEqual(code('NOT_FOUND'))
  })

  it('is closed while online booking is off, except for the business itself', async () => {
    const t = await seedBusiness(db, { settings: { bookingEnabled: false, minNoticeMinutes: 43_200 } })
    await expect(times(t)).rejects.toEqual(code('BOOKING_CLOSED'))
    const { days, timezone } = await getDashboardAvailability(ctx, t.businessId, query(t), now)
    expect(timezone).toBe('Africa/Lagos')
    expect(toTimes(days)[0]).toBe('09:00')
  })

  it('treats a booking\'s own time as free when moving it', async () => {
    const t = await seedBusiness(db)
    const other = await seedBusiness(db)
    const startsAt = lagos(`${MONDAY}T10:00`)
    const endsAt = lagos(`${MONDAY}T11:00`)
    const [customer] = await db.insert(s.customers).values({ businessId: t.businessId, name: 'Chi', phone: '08030000000' }).returning()
    const [booking] = await db.insert(s.bookings).values({
      businessId: t.businessId, reference: 'BF-MOVE0001', serviceId: t.service.id, staffId: t.staff.id, customerId: customer!.id,
      status: 'confirmed', source: 'dashboard', startsAt, endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 60, bufferMinutes: 0,
      priceMinor: 100, depositMinor: 0, currency: 'NGN', customerName: 'Chi'
    }).returning()
    const day = { from: MONDAY, to: MONDAY }
    const slots = async (q: { serviceId?: string, bookingId?: string }) => toTimes((await getDashboardAvailability(ctx, t.businessId, { ...day, ...q }, now)).days)
    expect(await slots({ serviceId: t.service.id })).not.toContain('10:00')
    expect(await slots({ bookingId: booking!.id })).toContain('10:00')
    await expect(getDashboardAvailability(ctx, other.businessId, { ...day, bookingId: booking!.id }, now)).rejects.toEqual(code('NOT_FOUND'))
  })

  it('applies minimum notice to customers', async () => {
    const t = await seedBusiness(db, { settings: { minNoticeMinutes: 43_200 } })
    expect(await times(t)).toEqual([])
  })
})
