import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { createBookingToken } from '../../server/lib/crypto'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

const { db, ctx, call, cookieFor, inbox } = await createSecurityApp()
const day = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3 })
const at = (hour: number, minute = 0) => day.set({ hour, minute }).toUTC().toISO()!

async function tenant(options: Parameters<typeof seedBusiness>[1] = { planId: 'business' }) {
  const seed = await seedBusiness(db, options)
  const cookie = await cookieFor(seed.owner.id)
  const base = `/api/businesses/${seed.businessId}`
  const contact = () => ({ name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' })
  const body = (hour: number, over: object = {}) => ({
    serviceId: seed.service.id, startsAt: at(hour), idempotencyKey: randomUUID(), customer: contact(), ...over
  })
  return {
    ...seed, base, cookie,
    api: (method: string, path: string, json?: unknown) => call(method, base + path, { cookie, body: json }),
    /** From a new address each time, so the hourly limit does not get in the way. */
    bookPublic: (hour: number, over?: object, ip?: string) => call('POST', `/api/public/${seed.business.slug}/bookings`, { ip, body: body(hour, over) }),
    book: (hour: number, over?: object) => call('POST', `${base}/bookings`, { cookie, body: body(hour, over) })
  }
}
const count = (responses: { status: number }[]) =>
  responses.reduce<Record<number, number>>((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {})
const overlaps = async (businessId: string) => Number((await db.execute(sql`
  SELECT count(*) FROM bookings a JOIN bookings b ON a.staff_id = b.staff_id AND a.id < b.id
  WHERE a.business_id = ${businessId} AND a.status <> 'cancelled' AND b.status <> 'cancelled'
    AND tstzrange(a.starts_at, a.busy_until) && tstzrange(b.starts_at, b.busy_until)`)).rows[0]!.count)

describe('double booking', () => {
  it('one request wins a contested slot, across the public page and the dashboard', async () => {
    const t = await tenant()
    const results = await Promise.all(Array.from({ length: 24 }, (_, i) => i % 2 ? t.book(10) : t.bookPublic(10)))
    expect(count(results)).toEqual({ 201: 1, 409: 23 })
  })

  it('moves, cancellations and new bookings racing for one slot never overlap', async () => {
    const t = await tenant()
    const ids = await Promise.all([9, 11, 13].map(async hour => (await t.book(hour)).json.id as string))
    const results = await Promise.all([
      ...ids.map(id => t.api('POST', `/bookings/${id}/reschedule`, { startsAt: at(15) })),
      t.api('POST', `/bookings/${ids[0]}/status`, { status: 'cancelled' }),
      t.book(15), t.bookPublic(15), t.bookPublic(14), t.bookPublic(15)
    ])
    expect(results.every(r => r.status < 500)).toBe(true)
    expect(await overlaps(t.businessId)).toBe(0)
    const { rows } = await db.execute(sql`SELECT 1 FROM bookings WHERE business_id = ${t.businessId} AND starts_at = ${at(15)} AND status <> 'cancelled'`)
    expect(rows).toHaveLength(1)
  })

  it('a retried submit makes one booking and never hands its link to someone else', async () => {
    const t = await tenant()
    const over = { idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email: 'chioma@test.local', phone: '08031234567' } }
    const same = await Promise.all(Array.from({ length: 5 }, () => t.bookPublic(9, over)))
    expect(new Set(same.map(r => r.json.token)).size).toBe(1)
    const stranger = await t.bookPublic(10, { ...over, customer: { ...over.customer, email: 'stranger@test.local' } })
    expect(stranger.status).toBe(409)
    expect(stranger.text).not.toContain(same[0]!.json.token)
  })
})

describe('booking input', () => {
  it('accepts only instants that were offered', async () => {
    const t = await tenant({ settings: { minNoticeMinutes: 60, maxAdvanceDays: 30 } })
    const refused = {
      'the past': DateTime.now().minus({ days: 1 }).set({ hour: 10 }).startOf('hour').toUTC().toISO(),
      'before opening': at(7),
      'running past closing': at(16, 30),
      'off the slot grid': at(9, 7),
      'a second off the grid': at(9).replace('00.000Z', '01.000Z'),
      'beyond the booking window': day.plus({ days: 60 }).set({ hour: 10 }).toUTC().toISO()
    }
    for (const [label, startsAt] of Object.entries(refused)) {
      expect([label, (await t.bookPublic(9, { startsAt })).status]).toEqual([label, 409])
    }
    // The same instant written with another offset is the same slot.
    expect((await t.bookPublic(9, { startsAt: day.set({ hour: 9 }).setZone('America/New_York').toISO() })).json.booking.startsAt).toBe(at(9))
  })

  it('refuses inactive and deleted services, inactive staff and a closed page', async () => {
    const t = await tenant()
    const colleague = await t.api('POST', '/staff', { name: 'Colleague', isActive: true })
    await t.api('PATCH', `/staff/${colleague.json.id}`, { isActive: false })
    expect((await t.bookPublic(9, { staffId: colleague.json.id })).status).toBe(404)
    await t.api('PATCH', `/services/${t.service.id}`, { isActive: false })
    expect((await t.bookPublic(9)).status).toBe(404)
    await t.api('PATCH', `/services/${t.service.id}`, { isActive: true })
    await t.api('PATCH', '/settings', { bookingEnabled: false })
    expect((await t.bookPublic(9)).json.data.code).toBe('BOOKING_CLOSED')
    await t.api('PATCH', '/settings', { bookingEnabled: true })
    await t.api('DELETE', `/services/${t.service.id}`)
    expect((await t.bookPublic(9)).status).toBe(404)
  })

  it('accepts named timezones only', async () => {
    // Postgres reads the sign of an offset the other way round, so reports and limits would be hours off.
    const t = await tenant()
    for (const timezone of ['+01:00', '-0500', 'Mars/Olympus', '']) {
      expect([timezone, (await t.api('PATCH', '', { timezone })).status]).toEqual([timezone, 422])
    }
    expect((await t.api('PATCH', '', { timezone: 'America/New_York' })).status).toBe(200)
  })

  it('takes price, deposit, status and source from the database', async () => {
    const t = await tenant()
    const { json } = await t.bookPublic(9, { priceMinor: 1, depositMinor: 0, currency: 'USD', status: 'confirmed', source: 'dashboard', durationMinutes: 5 })
    expect(json.booking).toMatchObject({ priceMinor: 5_000_000, depositMinor: 2_000_000, currency: 'NGN', status: 'pending', durationMinutes: 60 })
  })
})

describe('booking links', () => {
  it('open exactly one booking and cannot be derived from an id or another link', async () => {
    const t = await tenant()
    const [first, second] = [(await t.bookPublic(9)).json.token as string, (await t.bookPublic(11)).json.token as string]
    const [id, signature] = first.split('.') as [string, string]
    const forged = [
      id, `${id}.`, `${id}.${second.split('.')[1]}`, `${second.split('.')[0]}.${signature}`, `${first}=`, `${first}.x`, first.toUpperCase(),
      createBookingToken(id, 'another secret'), createBookingToken(id, ''), `${id}.${signature.slice(0, -1)}`
    ]
    for (const token of forged) {
      expect((await call('GET', `/api/public/bookings/${token}`)).status).toBe(404)
      expect((await call('POST', `/api/public/bookings/${token}/cancel`, { body: {} })).status).toBe(404)
    }
    expect((await call('GET', `/api/public/bookings/${first}`)).json).toMatchObject({ status: 'pending', startsAt: at(9) })
  })

  it('respect the policy of the business on the server', async () => {
    const t = await tenant({ settings: { allowCustomerCancel: false, changeWindowHours: 720 } })
    const link = `/api/public/bookings/${(await t.bookPublic(9)).json.token}`
    expect((await call('POST', `${link}/cancel`, { body: {} })).status).toBe(403)
    expect((await call('POST', `${link}/reschedule`, { body: { startsAt: at(12) } })).json.data.code).toBe('CHANGE_WINDOW_PASSED')
  })
})

describe('money', () => {
  it('parallel payments and refunds cannot exceed what is owed or paid', async () => {
    const t = await tenant()
    const { payment } = (await t.book(9)).json
    const record = (kind: 'transactions' | 'refunds', amountMinor: number, idempotencyKey: string = randomUUID()) =>
      t.api('POST', `/payments/${payment.id}/${kind}`, { amountMinor, method: 'cash', idempotencyKey })
    const times = <T>(n: number, run: () => Promise<T>) => Promise.all(Array.from({ length: n }, run))

    expect(count(await times(8, () => record('transactions', 5_000_000)))).toEqual({ 201: 1, 422: 7 })
    const key = randomUUID()
    expect(count(await times(8, () => record('refunds', 3_000_000, key)))).toEqual({ 201: 8 })
    expect(count(await times(8, () => record('refunds', 2_000_000)))).toEqual({ 201: 1, 422: 7 })
    expect((await t.api('GET', `/payments/${payment.id}`)).json).toMatchObject({ paidMinor: 5_000_000, refundedMinor: 5_000_000, status: 'refunded' })
  })

  it('amounts, methods and status cannot be tampered with', async () => {
    const t = await tenant()
    const { payment } = (await t.book(9)).json
    const attempts = [
      { amountMinor: -100 }, { amountMinor: 0 }, { amountMinor: 0.5 }, { amountMinor: '100' }, { amountMinor: 1e18 }, { amountMinor: null },
      { method: 'card' }, { occurredAt: '2099-01-01T00:00:00Z' }
    ]
    for (const over of attempts) {
      const body = { amountMinor: 100, method: 'cash', idempotencyKey: randomUUID(), ...over }
      expect([over, (await t.api('POST', `/payments/${payment.id}/transactions`, body)).status]).toEqual([over, 422])
    }
    const accepted = await t.api('POST', `/payments/${payment.id}/transactions`, {
      amountMinor: 100, method: 'cash', idempotencyKey: randomUUID(), status: 'paid', provider: 'paystack', paidMinor: 5_000_000
    })
    expect(accepted.json).toMatchObject({ status: 'partially_paid', paidMinor: 100, transactions: [{ provider: 'manual' }] })
    await expect(db.update(s.paymentTransactions).set({ amountMinor: 1 }).where(eq(s.paymentTransactions.paymentId, payment.id))).rejects.toThrow()
  })
})

describe('limits', () => {
  it('10 public bookings an hour per business and network, whatever the forwarding header says', async () => {
    const t = await tenant()
    const attempt = (i: number, ip: string) => call('POST', `/api/public/${t.business.slug}/bookings`, {
      ip, headers: { 'x-forwarded-for': `198.51.100.${i}` }, body: { serviceId: t.service.id, startsAt: at(7), idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email: `c-${i}@test.local`, phone: '08031234567' } }
    })
    for (const ip of [() => '203.0.113.20', (i: number) => `2001:db8:7:7::${i + 1}`]) {
      const results = await Promise.all(Array.from({ length: 14 }, (_, i) => attempt(i, ip(i))))
      expect(count(results)).toEqual({ 409: 10, 429: 4 })
    }
  })

  it('60 public bookings an hour per network over all businesses', async () => {
    const tenants = await Promise.all(Array.from({ length: 8 }, () => tenant()))
    const results = await Promise.all(tenants.flatMap(t => Array.from({ length: 8 }, () => t.bookPublic(7, {}, '203.0.113.30'))))
    expect(count(results)).toEqual({ 409: 60, 429: 4 })
  })

  it('parallel requests cannot exceed a plan', async () => {
    const t = await tenant({})
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => t.api('POST', '/services', { name: `Service ${i}`, priceMinor: 1, durationMinutes: 30 })))
    expect(count(results)).toEqual({ 201: 2, 402: 6 })
  })

  it('moving a booking back and forth cannot flood the customer', async () => {
    const t = await tenant()
    const email = `flood-${randomUUID()}@test.local`
    const { id } = (await t.book(9, { customer: { name: 'Vic Tim', email } })).json
    const results = []
    for (let i = 0; i < 16; i++) results.push(await t.api('POST', `/bookings/${id}/reschedule`, { startsAt: at(i % 2 ? 9 : 12) }))
    // Once refused, every other request asks for the time the booking already has, which is a harmless no-op.
    expect(results.some(r => r.status === 429)).toBe(true)
    const { history } = (await t.api('GET', `/bookings/${id}`)).json
    expect(history.filter((entry: { event: string }) => entry.event === 'rescheduled')).toHaveLength(10)
    expect((await inbox(email)).length).toBeLessThanOrEqual(11)
  })

  it('nobody else can use up the moves of a booking', async () => {
    const [t, outsider] = [await tenant(), await tenant()]
    const { token } = (await t.bookPublic(9)).json
    const id = token.split('.')[0]
    for (let i = 0; i < 11; i++) {
      expect((await outsider.api('POST', `/bookings/${id}/reschedule`, { startsAt: at(12) })).status).toBe(404)
    }
    // Failed attempts send no email, so they do not count either.
    await t.book(12)
    for (let i = 0; i < 11; i++) {
      expect((await call('POST', `/api/public/bookings/${token}/reschedule`, { body: { startsAt: at(12) } })).status).toBe(409)
    }
    // A customer who keeps moving does not lock out the business.
    for (let i = 0; i < 11; i++) await call('POST', `/api/public/bookings/${token}/reschedule`, { body: { startsAt: at(i % 2 ? 9 : 10) } })
    expect((await t.api('POST', `/bookings/${id}/reschedule`, { startsAt: at(14) })).status).toBe(200)
  })
})

describe('email content', () => {
  it('names cannot add headers, markup or links', async () => {
    const t = await tenant({ business: { name: '"Evil\r\nBcc: all@test.local" <a@evil.example>', email: `owner-${randomUUID()}@test.local` } })
    const email = `m-${randomUUID()}@test.local`
    await t.bookPublic(9, { customer: { name: '<img src=x onerror=alert(1)> https://evil.example', email, phone: '08031234567' }, note: '<script>alert(1)</script>' })
    for (const mail of [...await inbox(email), ...await inbox(t.business.email)]) {
      expect(`${mail.from}${mail.subject}`).not.toMatch(/[\r\n]/)
      expect(mail.from).toMatch(/^"[^"<>]*" <bookings@test\.local>$/)
      expect(mail.html).not.toMatch(/<script|<img src=x|href="https:\/\/evil/)
    }
    const [toCustomer] = await inbox(email)
    expect(toCustomer!.text).toContain('Hello,')
    expect(toCustomer!.html).toContain(`${ctx.env.appUrl}/booking/`)
  })
})
