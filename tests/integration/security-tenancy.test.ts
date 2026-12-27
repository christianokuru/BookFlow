import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { ROLES, type Role } from '../../shared/utils/constants'
import * as s from '../../server/db/schema'
import { sha256 } from '../../server/lib/crypto'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

// The payout routes are paused, so they are switched on to check who may use them.
vi.mock('../../shared/utils/features', () => ({ BOOKING_PAYMENTS: true }))

const paystack = await startFakePaystack()
afterAll(paystack.close)
const app = await createSecurityApp({ PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url })
const { db, call, cookieFor, createUser } = app
const PREFIX = '/api/businesses/:businessId'
const tomorrow = DateTime.now().setZone('Africa/Lagos').plus({ days: 1 })
const date = tomorrow.toISODate()!
const at = (hour: number) => tomorrow.startOf('day').set({ hour }).toUTC().toISO()!

/** A business with at least one row of everything a route can address. */
async function seedTenant() {
  const seed = await seedBusiness(db, { planId: 'business' })
  const { businessId, owner, staff, service } = seed
  const [admin, member] = [await createUser('Admin'), await createUser('Staff')]
  const [, membership] = await db.insert(s.memberships).values([
    { businessId, userId: admin.id, role: 'admin' }, { businessId, userId: member.id, role: 'staff' }
  ]).returning()
  const cookies: Record<Role, string> = { owner: await cookieFor(owner.id), admin: admin.cookie, staff: member.cookie }

  const base = `/api/businesses/${businessId}`
  const post = async (path: string, body: unknown) => {
    const response = await call('POST', base + path, { cookie: cookies.owner, body })
    if (response.status >= 300) throw new Error(`Seeding ${path} failed: ${response.text}`)
    return response.json
  }
  const customer = await post('/customers', { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local` })
  const note = await post(`/customers/${customer.id}/notes`, { body: 'Prefers mornings' })
  const booking = await post('/bookings', { serviceId: service.id, startsAt: at(9), customerId: customer.id, idempotencyKey: randomUUID() })
  const exception = await post('/exceptions', { kind: 'closed', date: tomorrow.plus({ days: 30 }).toISODate() })
  const period = await post('/blocked-periods', { startsAt: at(15), endsAt: at(16) })
  const invitation = await post('/invitations', { email: `i-${randomUUID()}@test.local`, role: 'staff' })
  const [image] = await db.insert(s.mediaAssets)
    .values({ businessId, contentType: 'image/png', size: 1, data: new Uint8Array(1), createdBy: owner.id }).returning()

  const ids: Record<string, string> = {
    // No such photo: `security-verification` covers the real ones.
    ':kind': 'none', ':businessId': businessId, ':serviceId': service.id, ':staffId': staff.id, ':memberId': membership!.id, ':customerId': customer.id,
    ':noteId': note.id, ':exceptionId': exception.id, ':periodId': period.id, ':invitationId': invitation.id,
    'bookings/:id': booking.id, 'payments/:id': booking.payment.id
  }
  return { ...seed, base, cookies, ids, imageId: image!.id }
}
type Tenant = Awaited<ReturnType<typeof seedTenant>>

interface RouteRule { allowed: readonly Role[], query?: (t: Tenant) => string, body?: (t: Tenant) => unknown }
const everyone = { allowed: ROLES } satisfies RouteRule
const managers = { allowed: ['owner', 'admin'] } satisfies RouteRule
const ownerOnly = { allowed: ['owner'] } satisfies RouteRule
const money = () => ({ amountMinor: 100, method: 'cash', idempotencyKey: randomUUID() })
const bank = () => ({ bankCode: '058', accountNumber: '0123456789' })
const profile = () => ({ name: 'Taken over' })

/** Written out by hand on purpose: it must not be derived from the permission matrix it checks. */
const RULES: Record<string, RouteRule> = {
  'GET ': everyone,
  'PATCH ': { ...managers, body: profile },
  'GET /analytics': managers,
  'GET /availability': { ...everyone, query: t => `?from=${date}&to=${date}&serviceId=${t.service.id}` },
  'GET /blocked-periods': everyone,
  'POST /blocked-periods': { ...managers, body: () => ({ startsAt: at(10), endsAt: at(11) }) },
  'DELETE /blocked-periods/:periodId': managers,
  'GET /bookings': everyone,
  'POST /bookings': {
    ...everyone,
    body: t => ({ serviceId: t.service.id, startsAt: at(11), customerId: t.ids[':customerId'], idempotencyKey: randomUUID() })
  },
  'GET /bookings/:id': everyone,
  'POST /bookings/:id/status': { ...everyone, body: () => ({ status: 'cancelled' }) },
  'POST /bookings/:id/reschedule': { ...everyone, body: () => ({ startsAt: at(12) }) },
  'GET /customers': everyone,
  'POST /customers': { ...everyone, body: () => ({ name: 'New Person', email: `n-${randomUUID()}@test.local` }) },
  'GET /customers/:customerId': everyone,
  'PATCH /customers/:customerId': { ...everyone, body: () => ({ name: 'Taken over', phone: '08030000000' }) },
  'POST /customers/:customerId/notes': { ...everyone, body: () => ({ body: 'Hello' }) },
  'DELETE /customers/:customerId/notes/:noteId': everyone,
  'GET /exceptions': everyone,
  'POST /exceptions': { ...managers, body: () => ({ kind: 'closed', date }) },
  'DELETE /exceptions/:exceptionId': managers,
  'POST /invitations': { ...managers, body: () => ({ email: `x-${randomUUID()}@test.local`, role: 'staff' }) },
  'DELETE /invitations/:invitationId': managers,
  'PUT /logo': managers,
  'DELETE /logo': managers,
  'POST /media': managers,
  'GET /members': managers,
  'PATCH /members/:memberId': { ...managers, body: () => ({ role: 'staff' }) },
  'DELETE /members/:memberId': managers,
  'GET /notifications': managers,
  'GET /payments': managers,
  'GET /payments/:id': managers,
  'POST /payments/:id/transactions': { ...managers, body: money },
  'POST /payments/:id/refunds': { ...managers, body: money },
  'GET /payout-account': managers,
  'PUT /payout-account': { ...ownerOnly, body: bank },
  'DELETE /payout-account': ownerOnly,
  'GET /payout-account/banks': ownerOnly,
  'POST /payout-account/resolve': { ...ownerOnly, body: bank },
  'GET /schedule': everyone,
  'PUT /schedule': { ...managers, body: () => ({ days: [] }) },
  'GET /services': everyone,
  'POST /services': { ...managers, body: () => ({ name: 'New service', priceMinor: 1, durationMinutes: 30 }) },
  'PUT /services/order': { ...managers, body: t => ({ ids: [t.service.id] }) },
  'PATCH /services/:serviceId': { ...managers, body: profile },
  'DELETE /services/:serviceId': managers,
  'GET /settings': everyone,
  'PATCH /settings': { ...managers, body: () => ({ bookingEnabled: false }) },
  'GET /staff': everyone,
  'POST /staff': { ...managers, body: () => ({ name: 'New staff' }) },
  'PATCH /staff/:staffId': { ...managers, body: profile },
  'DELETE /staff/:staffId': managers,
  'GET /subscription': managers,
  'POST /subscription/change': { ...ownerOnly, body: () => ({ planId: 'free' }) },
  'DELETE /subscription/change': ownerOnly,
  'POST /subscription/checkout': { ...ownerOnly, body: () => ({ planId: 'starter' }) },
  'GET /verification': ownerOnly,
  'POST /verification': { ...ownerOnly, body: () => ({ legalName: 'Ada Obi', idType: 'nin', profileUrl: 'https://example.com' }) },
  'POST /verification/checkout': ownerOnly,
  'PUT /verification/photos/:kind': ownerOnly
}

const fill = (path: string, ids: Record<string, string>) =>
  Object.entries(ids).reduce((result, [name, id]) => result.replace(name, name.includes('/') ? name.replace(':id', id) : id), path)

/** Calls one route with ids and body of `target`; `businessId` can point somewhere else. */
function attempt(route: string, target: Tenant, options: { cookie?: string, businessId?: string } = {}) {
  const [method, path] = route.split(' ') as [string, string]
  const rule = RULES[route]!
  const url = fill(PREFIX + path, { ...target.ids, ':businessId': options.businessId ?? target.businessId }) + (rule.query?.(target) ?? '')
  return call(method, url, { cookie: options.cookie, body: rule.body?.(target) })
}

/** Every row that belongs to the tenant, from every table with a `business_id`. */
async function snapshot(businessId: string) {
  const { rows: tables } = await db.execute<{ name: string }>(sql`
    SELECT table_name AS name FROM information_schema.columns
    WHERE column_name = 'business_id' AND table_schema = 'public' ORDER BY 1`)
  const result: Record<string, unknown> = {}
  for (const { name } of tables) {
    const { rows } = await db.execute(sql`
      SELECT coalesce(jsonb_agg(t ORDER BY t::text), '[]') AS rows FROM ${sql.identifier(name)} t WHERE business_id = ${businessId}`)
    result[name] = rows[0]!.rows
  }
  result.businesses = (await db.execute(sql`SELECT * FROM businesses WHERE id = ${businessId}`)).rows
  return result
}

const routes = Object.keys(RULES)

describe('tenant routes', () => {
  it('are all listed here', () => {
    const deployed = app.routes.filter(route => route.includes(` ${PREFIX}`)).map(route => route.replace(PREFIX, ''))
    expect(deployed.sort()).toEqual([...routes].sort())
  })

  it('reject visitors, members of other businesses and forged ids without changing anything', async () => {
    const [victim, attacker] = [await seedTenant(), await seedTenant()]
    const before = await snapshot(victim.businessId)
    const failures: string[] = []
    const check = (label: string, route: string, status: number, expected: number) => {
      if (status !== expected) failures.push(`${label}: ${route} answered ${status}, expected ${expected}`)
    }

    for (const route of routes) {
      check('visitor', route, (await attempt(route, victim)).status, 401)
      check('outsider', route, (await attempt(route, victim, { cookie: attacker.cookies.owner })).status, 404)
      // The classic IDOR: a business the caller does own, combined with ids of someone else's rows.
      if (route.includes(':')) {
        const response = await attempt(route, victim, { cookie: attacker.cookies.owner, businessId: attacker.businessId })
        check('foreign id', route, response.status, 404)
      }
    }
    expect(failures).toEqual([])
    expect(await snapshot(victim.businessId)).toEqual(before)
  })

  it('refuse roles without the permission and never answer 403 to roles that have it', async () => {
    const tenant = await seedTenant()
    const failures: string[] = []
    for (const route of routes) {
      for (const role of ROLES) {
        const allowed = RULES[route]!.allowed.includes(role)
        // Only reads are tried where they are allowed: a write would change what the next one sees.
        if (allowed && !route.startsWith('GET')) continue
        const { status } = await attempt(route, tenant, { cookie: tenant.cookies[role] })
        if (status !== (allowed ? 200 : 403)) failures.push(`${role}: ${route} answered ${status}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('do not accept rows of another business in a body or query', async () => {
    const [victim, own] = [await seedTenant(), await seedTenant()]
    const cookie = own.cookies.owner
    const before = await snapshot(victim.businessId)
    const booking = { serviceId: own.service.id, startsAt: at(13), idempotencyKey: randomUUID(), customer: { name: 'Any One', phone: '08031234567' } }
    const range = `from=${date}&to=${date}`
    const attempts: [string, string, unknown?][] = [
      ['POST', '/bookings', { ...booking, serviceId: victim.service.id }],
      ['POST', '/bookings', { ...booking, staffId: victim.staff.id }],
      ['POST', '/bookings', { ...booking, customer: undefined, customerId: victim.ids[':customerId'] }],
      ['POST', `/bookings/${own.ids['bookings/:id']}/reschedule`, { startsAt: at(14), staffId: victim.staff.id }],
      ['POST', '/blocked-periods', { startsAt: at(10), endsAt: at(11), staffId: victim.staff.id }],
      ['POST', '/services', { name: 'Stolen image', priceMinor: 1, durationMinutes: 30, imageAssetId: victim.imageId }],
      ['PATCH', `/services/${own.service.id}`, { imageAssetId: victim.imageId }],
      ['PUT', '/services/order', { ids: [own.service.id, victim.service.id] }],
      ['GET', `/availability?${range}&serviceId=${victim.service.id}`],
      ['GET', `/availability?${range}&serviceId=${own.service.id}&staffId=${victim.staff.id}`],
      ['GET', `/availability?${range}&bookingId=${victim.ids['bookings/:id']}`]
    ]
    for (const [method, path, body] of attempts) {
      const { status } = await call(method, own.base + path, { cookie, body })
      expect([method, path, status]).toEqual([method, path, 404])
    }
    for (const filter of [`customerId=${victim.ids[':customerId']}`, `staffId=${victim.staff.id}`, `serviceId=${victim.service.id}`]) {
      expect((await call('GET', `${own.base}/bookings?${filter}`, { cookie })).json).toMatchObject({ total: 0, items: [] })
    }
    expect(await snapshot(victim.businessId)).toEqual(before)
  })
})

describe('role boundaries', () => {
  it('admins cannot reach admin or owner level, and nobody can become owner', async () => {
    const tenant = await seedTenant()
    const { base, cookies, businessId, owner } = tenant
    const [ownerRow] = await db.select().from(s.memberships).where(sql`business_id = ${businessId} AND user_id = ${owner.id}`)
    const [adminRow] = await db.select().from(s.memberships).where(sql`business_id = ${businessId} AND role = 'admin'`)
    const staffPath = `${base}/members/${tenant.ids[':memberId']}`
    const as = (role: Role, method: string, path: string, body?: unknown) => call(method, path, { cookie: cookies[role], body })

    expect((await as('admin', 'PATCH', staffPath, { role: 'admin' })).status).toBe(403)
    expect((await as('admin', 'POST', `${base}/invitations`, { email: 'friend@test.local', role: 'admin' })).status).toBe(403)
    for (const member of [ownerRow!, adminRow!]) {
      expect((await as('admin', 'PATCH', `${base}/members/${member.id}`, { role: 'staff' })).status).toBe(403)
      expect((await as('admin', 'DELETE', `${base}/members/${member.id}`)).status).toBe(403)
    }
    expect((await as('owner', 'PATCH', staffPath, { role: 'owner' })).status).toBe(422)
    expect((await as('owner', 'POST', `${base}/invitations`, { email: 'friend@test.local', role: 'owner' })).status).toBe(422)
    expect((await as('owner', 'DELETE', `${base}/members/${ownerRow!.id}`)).status).toBe(403)
  })

  it('a demoted or removed member loses access with the next request', async () => {
    const { base, cookies, businessId } = await seedTenant()
    const [admin] = await db.select().from(s.memberships).where(sql`business_id = ${businessId} AND role = 'admin'`)
    const path = `${base}/members/${admin!.id}`
    expect((await call('GET', `${base}/payments`, { cookie: cookies.admin })).status).toBe(200)
    await call('PATCH', path, { cookie: cookies.owner, body: { role: 'staff' } })
    expect((await call('GET', `${base}/payments`, { cookie: cookies.admin })).status).toBe(403)
    await call('DELETE', path, { cookie: cookies.owner })
    expect((await call('GET', base, { cookie: cookies.admin })).status).toBe(404)
  })

  it('an invitation works once, only for the invited address, and stores no usable token', async () => {
    const { base, businessId, cookies } = await seedTenant()
    const invited = await createUser('Invited')
    const thief = await createUser('Thief')
    await call('POST', `${base}/invitations`, { cookie: cookies.owner, body: { email: invited.email, role: 'admin' } })
    const [mail] = await app.inbox(invited.email)
    const token = /\/invite\/([\w-]+)/.exec(mail!.text)![1]!
    const accept = (cookie?: string) => call('POST', '/api/invitations/accept', { cookie, body: { token } })

    const { rows } = await db.execute(sql`SELECT * FROM invitations WHERE business_id = ${businessId} AND email = ${invited.email}`)
    expect(JSON.stringify(rows)).not.toContain(token)
    expect(rows[0]!.token_hash).toBe(sha256(token))

    expect((await accept()).status).toBe(401)
    expect((await accept(thief.cookie)).status).toBe(403)
    const results = await Promise.all(Array.from({ length: 5 }, () => accept(invited.cookie)))
    expect(results.map(r => r.status).sort()).toEqual([200, 404, 404, 404, 404])
    expect((await call('GET', `${base}/payments`, { cookie: invited.cookie })).status).toBe(200)
  })

  it('staff see no money in the endpoints they share with managers', async () => {
    const { base, cookies, ids } = await seedTenant()
    const get = async (path: string) => (await call('GET', base + path, { cookie: cookies.staff })).json
    expect((await get('/bookings')).items[0].paymentStatus).toBeNull()
    expect((await get(`/bookings/${ids['bookings/:id']}`)).payment).toBeNull()
    expect((await get(`/customers/${ids[':customerId']}`)).totalPaidMinor).toBeNull()
  })
})
