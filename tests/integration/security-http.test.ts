import { createHmac, randomUUID } from 'node:crypto'
import { inspect } from 'node:util'
import { eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { seedBusiness } from '../helpers/context'
import { APP_URL, createSecurityApp } from '../helpers/security-app'

const WEBHOOK_SECRET = `whsec_${Buffer.from('security-test-webhook').toString('base64')}`
const { db, call, cookieFor } = await createSecurityApp({ RESEND_WEBHOOK_SECRET: WEBHOOK_SECRET })
const day = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3 })
const at = (hour: number) => day.set({ hour }).toUTC().toISO()!

async function signedIn() {
  const seed = await seedBusiness(db)
  return { ...seed, base: `/api/businesses/${seed.businessId}`, cookie: await cookieFor(seed.owner.id) }
}
const bookingBody = (serviceId: string, over: object = {}) => ({
  serviceId, startsAt: at(9), idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }, ...over
})
afterEach(() => vi.restoreAllMocks())

describe('cross-site requests', () => {
  const foreign: [string, string | null][] = [
    ['no Origin', null], ['an opaque origin', 'null'], ['another site', 'https://evil.example'],
    ['our origin as a prefix', `${APP_URL}.evil.example`], ['our origin as user info', `${APP_URL}@evil.example`],
    ['another port', 'http://localhost:3001'], ['another scheme', 'https://localhost:3000'], ['two origins', `${APP_URL}, https://evil.example`]
  ]
  it.each(foreign)('blocks state changes with %s', async (_label, origin) => {
    const { base, cookie, businessId } = await signedIn()
    for (const [method, path] of [['PATCH', base], ['POST', '/api/auth/sign-out'], ['POST', '/api/auth/sign-in/email'], ['POST', '/api/invitations/accept']] as const) {
      expect((await call(method, path, { origin, cookie, body: { name: 'Taken over' } })).status).toBe(403)
    }
    const [business] = await db.select().from(s.businesses).where(eq(s.businesses.id, businessId))
    expect(business!.name).toBe('Ada Beauty')
  })

  it.each([
    '//api/auth/sign-out', '/api//auth/sign-out', '/%61pi/auth/sign-out', '/api%2fauth/sign-out', '/%2fapi/auth/sign-out', '/API/auth/sign-out',
    '/x/../api/auth/sign-out', '/api/webhooks/../auth/sign-out', '/api/webhooks/%2e%2e/auth/sign-out', '/api/webhooks/..%2fauth/sign-out',
    '/api%5cauth/sign-out', '/;/api/auth/sign-out', '/api/auth/sign-out/'
  ])('has no spelling of a path that skips the check: %s', async (path) => {
    const { cookie } = await signedIn()
    const { status } = await call('POST', path, { origin: null, cookie, body: {} })
    expect([403, 404]).toContain(status)
    expect((await call('GET', '/api/me', { cookie })).status).toBe(200)
  })

  it('never changes state on GET, whatever the override header says, and sends no CORS headers', async () => {
    const { base, cookie } = await signedIn()
    const override = await call('GET', '/api/auth/sign-out', { cookie, headers: { 'x-http-method-override': 'POST', 'origin': 'https://evil.example' } })
    expect(override.status).toBe(404)
    const read = await call('GET', base, { cookie, headers: { origin: 'https://evil.example' } })
    expect(read.status).toBe(200)
    expect([...read.headers.keys()].filter(name => name.startsWith('access-control'))).toEqual([])
  })
})

describe('responses', () => {
  it('carry security headers and are never cached', async () => {
    for (const path of ['/api/plans', '/api/me']) {
      const { headers } = await call('GET', path)
      expect(headers.get('x-content-type-options')).toBe('nosniff')
      expect(headers.get('x-frame-options')).toBe('DENY')
      expect(headers.get('strict-transport-security')).toContain('max-age=')
      expect(headers.get('cache-control')).toBe('no-store')
    }
  })

  it('hide the cause of an unexpected error, and keep customer details out of the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { cookie, base } = await signedIn()
    await db.execute('ALTER TABLE customers ADD CONSTRAINT boom CHECK (name <> \'Private Person\')')
    const response = await call('POST', `${base}/customers`, { cookie, body: { name: 'Private Person', email: 'private@person.test' } })
    await db.execute('ALTER TABLE customers DROP CONSTRAINT boom')

    expect(response.status).toBe(500)
    expect(response.json.data).toEqual({ code: 'INTERNAL', message: 'Something went wrong.' })
    const logged = log.mock.calls.map(args => inspect(args, { depth: 10 })).join('\n')
    expect(logged).toContain('boom')
    expect(logged).not.toMatch(/Private Person|private@person/)
  })
})

describe('input', () => {
  it('cannot assign fields a client does not own', async () => {
    const own = await signedIn()
    const other = await signedIn()
    const patched = await call('PATCH', own.base, {
      cookie: own.cookie, body: { name: 'Renamed', id: other.businessId, logoAssetId: randomUUID(), createdAt: '2000-01-01T00:00:00Z' }
    })
    expect(patched.json).toMatchObject({ id: own.businessId, name: 'Renamed', logoUrl: null, createdAt: own.business.createdAt.toISOString() })

    const settings = await call('PATCH', `${own.base}/settings`, { cookie: own.cookie, body: { businessId: other.businessId, autoConfirm: true } })
    expect(settings.status).toBe(200)
    const [untouched] = await db.select().from(s.businessSettings).where(eq(s.businessSettings.businessId, other.businessId))
    expect(untouched!.autoConfirm).toBe(false)

    const service = await call('POST', `${own.base}/services`, {
      cookie: own.cookie, body: { name: 'Extra', priceMinor: 1, durationMinutes: 30, businessId: other.businessId, sortOrder: -5 }
    })
    const [row] = await db.select().from(s.services).where(eq(s.services.id, service.json.id))
    expect(row).toMatchObject({ businessId: own.businessId, sortOrder: 1 })
  })

  it('cannot grant itself a paid plan', async () => {
    const { base, cookie, businessId } = await signedIn()
    const created = await call('POST', '/api/businesses', {
      cookie, body: { name: 'Second', category: 'beauty', email: 'second@test.local', slug: `s-${randomUUID().slice(0, 8)}`, planId: 'business' }
    })
    expect((await call('GET', `/api/businesses/${created.json.id}/subscription`, { cookie })).json.plan.id).toBe('free')
    await call('POST', `${base}/subscription/change`, { cookie, body: { planId: 'business', status: 'active', currentPeriodEnd: '2099-01-01T00:00:00Z' } })
    const [subscription] = await db.select().from(s.subscriptions).where(eq(s.subscriptions.businessId, businessId))
    expect(subscription).toMatchObject({ planId: 'free', requestedPlanId: 'business', currentPeriodEnd: null })
  })

  it('treats SQL and LIKE syntax in a search as text', async () => {
    const { base, cookie } = await signedIn()
    for (const name of ['Percent 100%', 'Under_score', 'Back\\slash', 'Plain']) {
      await call('POST', `${base}/customers`, { cookie, body: { name, email: `s-${randomUUID()}@test.local` } })
    }
    const search = async (term: string) =>
      (await call('GET', `${base}/customers?search=${encodeURIComponent(term)}`, { cookie })).json.items.map((c: { name: string }) => c.name)
    expect(await search('%')).toEqual(['Percent 100%'])
    expect(await search('_')).toEqual(['Under_score'])
    expect(await search('\\')).toEqual(['Back\\slash'])
    expect(await search('\' OR 1=1 --')).toEqual([])
    for (const list of ['bookings', 'payments']) {
      expect((await call('GET', `${base}/${list}?search=${encodeURIComponent('\'); DROP TABLE bookings; --')}`, { cookie })).json.total).toBe(0)
    }
  })

  it('answers malformed values with a client error, not a 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { base, cookie, service, business } = await signedIn()
    const page = `/api/public/${business.slug}`
    const attempts: [string, string, unknown?][] = [
      ['GET', '/api/public/%00'],
      ['GET', `${page}/availability?serviceId=${service.id}&from=0000-01-01&to=0000-01-02`],
      ['POST', `${page}/bookings`, bookingBody(service.id, { startsAt: '9999-12-31T23:59:59Z' })],
      ['POST', `${page}/bookings`, bookingBody(service.id, { startsAt: '0000-01-01T00:00:00Z' })],
      ['POST', `${page}/bookings`, bookingBody(service.id, { note: 'a\u0000b' })],
      ['GET', `${base}/bookings?search=%00`],
      ['GET', `${base}/customers?search=%00`],
      ['GET', `${base}/bookings?from=0000-01-01`],
      ['GET', `${base}/payments?from=0000-01-01`],
      ['GET', `${base}/analytics?range=custom&from=0000-01-01&to=0000-01-02`],
      ['POST', `${base}/customers`, { name: 'Nul\u0000byte', phone: '08031234567' }],
      ['POST', `${base}/exceptions`, { kind: 'closed', date: '0000-01-01' }],
      ['POST', `${base}/blocked-periods`, { startsAt: '0000-01-01T00:00:00Z', endsAt: '9999-12-31T00:00:00Z' }]
    ]
    const failures = []
    for (const [method, path, body] of attempts) {
      const { status } = await call(method, path, { cookie, body })
      if (status < 400 || status >= 500) failures.push(`${method} ${path} ${JSON.stringify(body) ?? ''}: ${status}`)
    }
    expect(failures).toEqual([])
  })

  it('rejects oversized and broken JSON', async () => {
    const { business } = await signedIn()
    const path = `/api/public/${business.slug}/bookings`
    expect((await call('POST', path, { raw: JSON.stringify({ note: 'a'.repeat(100_000) }) })).status).toBe(413)
    expect((await call('POST', path, { raw: '['.repeat(50_000) })).status).toBe(400)
    expect((await call('POST', path, { raw: '{"__proto__":{"admin":true}}' })).status).toBe(422)
  })
})

describe('image upload', () => {
  const PNG = Buffer.from('89504e470d0a1a0a', 'hex')
  const upload = async (raw: BodyInit, type: string) => {
    const { base, cookie } = await signedIn()
    return call('POST', `${base}/media`, { cookie, raw, headers: { 'content-type': type } })
  }

  it('decides by content, so markup and SVG are refused whatever they claim to be', async () => {
    expect((await upload('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>', 'image/svg+xml')).status).toBe(422)
    expect((await upload('<html><script>alert(1)</script></html>', 'image/png')).status).toBe(422)
    expect((await upload(new Uint8Array(0), 'image/png')).status).toBe(422)
  })

  it('serves a file that is both image and markup only as an inert image', async () => {
    const stored = await upload(Buffer.concat([PNG, Buffer.from('<script>alert(1)</script>')]), 'text/html')
    expect(stored.status).toBe(201)
    const { headers } = await call('GET', stored.json.url)
    expect(headers.get('content-type')).toBe('image/png')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('content-security-policy')).toBe('default-src \'none\'')
  })

  it('enforces the size limit on the bytes received when no length is declared', async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(PNG))
        for (let i = 0; i < 9; i++) controller.enqueue(new Uint8Array(64 * 1024))
        controller.close()
      }
    })
    expect((await upload(stream, 'image/png')).status).toBe(413)
  })
})

describe('email webhook', () => {
  const send = (raw: string, { timestamp = Math.floor(Date.now() / 1000), signed = raw } = {}) => {
    const key = Buffer.from(WEBHOOK_SECRET.slice(6), 'base64')
    const signature = createHmac('sha256', key).update(`msg_1.${timestamp}.${signed}`).digest('base64')
    return call('POST', '/api/webhooks/resend', {
      origin: null, raw, headers: { 'svix-id': 'msg_1', 'svix-timestamp': String(timestamp), 'svix-signature': `v1,${signature}` }
    })
  }

  it('acts only on a fresh, untampered, signed delivery', async () => {
    const { businessId } = await signedIn()
    const [email] = await db.insert(s.emailNotifications).values({
      businessId, template: 'member_invitation', recipient: 'a@test.local', dedupeKey: randomUUID(), status: 'sent', providerMessageId: 'email_1'
    }).returning()
    const status = async () => (await db.select().from(s.emailNotifications).where(eq(s.emailNotifications.id, email!.id)))[0]!.status
    const event = JSON.stringify({ type: 'email.bounced', data: { email_id: 'email_1' } })

    expect((await call('POST', '/api/webhooks/resend', { origin: null, raw: event })).status).toBe(401)
    expect((await send(event, { signed: '{}' })).status).toBe(401)
    expect((await send(event, { timestamp: Math.floor(Date.now() / 1000) - 600 })).status).toBe(401)
    expect(await status()).toBe('sent')
    expect((await send(event)).status).toBe(200)
    expect(await status()).toBe('bounced')
  })
})
