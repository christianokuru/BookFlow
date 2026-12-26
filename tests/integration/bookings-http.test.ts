import { randomUUID } from 'node:crypto'
import { createApp, createRouter, toWebHandler } from 'h3'
import { DateTime } from 'luxon'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import listHandler from '../../server/api/businesses/[businessId]/bookings/index.get'
import tokenAvailabilityHandler from '../../server/api/public/bookings/[token]/availability.get'
import cancelHandler from '../../server/api/public/bookings/[token]/cancel.post'
import viewHandler from '../../server/api/public/bookings/[token]/index.get'
import rescheduleHandler from '../../server/api/public/bookings/[token]/reschedule.post'
import availabilityHandler from '../../server/api/public/[slug]/availability.get'
import createHandler from '../../server/api/public/[slug]/bookings.post'
import { releaseAppContext } from '../../server/lib/context'
import { createTestContext, seedBusiness } from '../helpers/context'

const { db, close } = createTestContext()
const request = toWebHandler(createApp({ onAfterResponse: event => releaseAppContext(event), onError: (_e, event) => releaseAppContext(event) }).use(
  createRouter()
    .get('/api/public/bookings/:token', viewHandler)
    .get('/api/public/bookings/:token/availability', tokenAvailabilityHandler)
    .post('/api/public/bookings/:token/cancel', cancelHandler)
    .post('/api/public/bookings/:token/reschedule', rescheduleHandler)
    .get('/api/public/:slug/availability', availabilityHandler)
    .post('/api/public/:slug/bookings', createHandler)
    .get('/api/businesses/:businessId/bookings', listHandler)
))

let previousUrl: string | undefined
beforeAll(() => {
  previousUrl = process.env.DATABASE_URL
  process.env.DATABASE_URL = process.env.TEST_FILE_DATABASE_URL!
})
afterAll(async () => {
  if (previousUrl === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = previousUrl
  await close()
})

async function call(method: 'GET' | 'POST', path: string, options: { body?: unknown, ip?: string } = {}) {
  const response = await request(new Request(`http://localhost${path}`, {
    method,
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': options.ip ?? randomUUID() },
    body: options.body === undefined ? undefined : JSON.stringify(options.body)
  }))
  return { status: response.status, body: await response.json() }
}

type Seed = Awaited<ReturnType<typeof seedBusiness>>
const day = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3 })
const at = (hour: number) => day.set({ hour }).toUTC().toISO()!
const date = day.toISODate()!
const payload = (t: Seed, hour: number, email = `c-${randomUUID()}@test.local`) => ({
  serviceId: t.service.id, startsAt: at(hour), idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email, phone: '08031234567' }
})

describe('public booking endpoints', () => {
  it('books, views, moves and cancels through the signed link', async () => {
    const t = await seedBusiness(db)
    const base = `/api/public/${t.business.slug}`
    const before = await call('GET', `${base}/availability?serviceId=${t.service.id}&from=${date}&to=${date}`)
    expect(before.status).toBe(200)
    expect(before.body.days[0].slots[0]).toEqual({ startsAt: at(9), endsAt: at(10) })

    const created = await call('POST', `${base}/bookings`, { body: payload(t, 9) })
    expect(created.status).toBe(201)
    const link = `/api/public/bookings/${created.body.token}`
    expect((await call('GET', link)).body).toMatchObject({ status: 'pending', startsAt: at(9) })
    expect((await call('GET', `${link}/availability?from=${date}&to=${date}`)).body.days).toHaveLength(1)
    expect((await call('GET', `${link}/availability?from=2030-01-01&to=2030-03-01`)).status).toBe(422)
    expect((await call('POST', `${link}/reschedule`, { body: { startsAt: at(12) } })).body.startsAt).toBe(at(12))
    expect((await call('POST', `${link}/cancel`, { body: {} })).body.status).toBe('cancelled')
  })

  it('ignores price, status and tenant sent by the client', async () => {
    const [t, other] = await Promise.all([seedBusiness(db), seedBusiness(db)])
    const { body } = await call('POST', `/api/public/${t.business.slug}/bookings`, {
      body: { ...payload(t, 9), priceMinor: 1, depositMinor: 0, status: 'confirmed', businessId: other.businessId }
    })
    expect(body.booking).toMatchObject({ priceMinor: 5_000_000, status: 'pending', business: { slug: t.business.slug } })
  })

  it('returns safe errors', async () => {
    const t = await seedBusiness(db)
    const path = `/api/public/${t.business.slug}/bookings`
    expect(await call('POST', path, { body: { ...payload(t, 9), customer: { name: 'A' } } })).toMatchObject({ status: 422, body: { data: { code: 'VALIDATION_FAILED' } } })
    expect(await call('POST', path, { body: payload(t, 3) })).toMatchObject({ status: 409, body: { data: { code: 'SLOT_UNAVAILABLE' } } })
    expect(await call('GET', '/api/public/bookings/forged.token')).toMatchObject({ status: 404, body: { data: { code: 'NOT_FOUND' } } })
  })

  it('limits bookings per address and per email within a business', async () => {
    const t = await seedBusiness(db)
    const path = `/api/public/${t.business.slug}/bookings`
    const statuses = async (n: number, run: () => ReturnType<typeof call>) => {
      const seen = []
      for (let i = 0; i < n; i++) seen.push((await run()).status)
      return seen
    }
    // 03:00 is never offered, so only the limiter changes the outcome.
    const ip = randomUUID()
    expect(await statuses(11, () => call('POST', path, { ip, body: payload(t, 3) }))).toEqual([...Array(10).fill(409), 429])
    expect(await statuses(6, () => call('POST', path, { body: payload(t, 3, 'same@test.local') }))).toEqual([...Array(5).fill(409), 429])
  })
})

it('requires a session for the dashboard list', async () => {
  const t = await seedBusiness(db)
  expect(await call('GET', `/api/businesses/${t.businessId}/bookings`)).toMatchObject({ status: 401 })
})
