import { createApp, createRouter, toWebHandler, type EventHandler } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { releaseAppContext } from '../../server/lib/context'
import { createTestContext, seedBusiness } from '../helpers/context'
import { entry, insertBooking, type Tenant } from './payments-fixtures'

/** Signing in is covered elsewhere; here the session is whoever the test says it is. */
const session = vi.hoisted(() => ({ userId: null as string | null }))
vi.mock('../../server/lib/auth', () => ({
  getSession: async () => session.userId ? { user: { id: session.userId } } : null
}))

const { db, close } = createTestContext()
let tenant: Tenant
let outsider: Tenant
const users: Record<'admin' | 'staff', string> = { admin: '', staff: '' }
let request: (method: string, path: string, body?: unknown) => Promise<{ status: number, body: { data?: { code: string }, [key: string]: unknown } }>

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_FILE_DATABASE_URL!);
  [tenant, outsider] = await Promise.all([seedBusiness(db), seedBusiness(db)])
  for (const role of ['admin', 'staff'] as const) {
    const [member] = await db.insert(s.user).values({ name: role, email: `${role}-${tenant.businessId}@test.local`, emailVerified: true }).returning()
    await db.insert(s.memberships).values({ businessId: tenant.businessId, userId: member!.id, role })
    users[role] = member!.id
  }

  const load = async (path: string) => (await import(path) as { default: EventHandler }).default
  const base = '../../server/api/businesses/[businessId]'
  const router = createRouter()
    .get('/plans', await load('../../server/api/plans.get.ts'))
    .get('/b/:businessId/payments', await load(`${base}/payments/index.get.ts`))
    .get('/b/:businessId/payments/:id', await load(`${base}/payments/[id]/index.get.ts`))
    .post('/b/:businessId/payments/:id/transactions', await load(`${base}/payments/[id]/transactions.post.ts`))
    .post('/b/:businessId/payments/:id/refunds', await load(`${base}/payments/[id]/refunds.post.ts`))
    .get('/b/:businessId/analytics', await load(`${base}/analytics.get.ts`))
    .get('/b/:businessId/subscription', await load(`${base}/subscription/index.get.ts`))
    .post('/b/:businessId/subscription/change', await load(`${base}/subscription/change.post.ts`))
    .delete('/b/:businessId/subscription/change', await load(`${base}/subscription/change.delete.ts`))
  const app = createApp({ onAfterResponse: event => releaseAppContext(event), onError: (_error, event) => releaseAppContext(event) }).use(router)
  const handle = toWebHandler(app)
  request = async (method, path, body) => {
    const response = await handle(new Request(`http://localhost${path}`, {
      method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json' }
    }))
    return { status: response.status, body: await response.json() }
  }
})
afterAll(async () => {
  vi.unstubAllEnvs()
  await close()
})

const url = (path: string) => `/b/${tenant.businessId}${path}`
/** An entry as a browser sends it. */
const payload = (amountMinor: number, extra: Record<string, unknown> = {}) => ({ ...entry(amountMinor), ...extra })

describe('payments, analytics and billing routes', () => {
  it('serves plans to anyone and everything else to signed-in members only', async () => {
    session.userId = null
    expect((await request('GET', '/plans')).status).toBe(200)
    expect(await request('GET', url('/payments'))).toMatchObject({ status: 401 })
    session.userId = outsider.owner.id
    const { paymentId } = await insertBooking(db, tenant)
    for (const [method, path, body] of [
      ['GET', '/payments'], ['GET', `/payments/${paymentId}`], ['POST', `/payments/${paymentId}/transactions`, payload(100)],
      ['POST', `/payments/${paymentId}/refunds`, payload(100)], ['GET', '/analytics'], ['GET', '/subscription'],
      ['POST', '/subscription/change', { planId: 'starter' }], ['DELETE', '/subscription/change']
    ] as const) {
      expect(await request(method, url(path), body), `${method} ${path}`).toMatchObject({ status: 404, body: { data: { code: 'NOT_FOUND' } } })
    }
    // Their own business in the URL does not make the payment theirs.
    expect((await request('GET', `/b/${outsider.businessId}/payments/${paymentId}`)).status).toBe(404)
  })

  it('keeps money away from staff and plan changes with the owner', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    session.userId = users.staff
    for (const path of ['/payments', `/payments/${paymentId}`, '/analytics', '/subscription']) expect((await request('GET', url(path))).status).toBe(403)
    expect((await request('POST', url(`/payments/${paymentId}/transactions`), payload(100))).status).toBe(403)

    session.userId = users.admin
    expect((await request('GET', url('/subscription'))).status).toBe(200)
    expect((await request('POST', url('/subscription/change'), { planId: 'starter' })).status).toBe(403)
    expect((await request('DELETE', url('/subscription/change'))).status).toBe(403)

    session.userId = tenant.owner.id
    expect(await request('POST', url('/subscription/change'), { planId: 'starter' })).toMatchObject({ status: 200, body: { requestedPlanId: 'starter', plan: { id: 'free' } } })
    expect(await request('DELETE', url('/subscription/change'))).toMatchObject({ status: 200, body: { requestedPlanId: null } })
  })

  it('records and refunds, ignoring any status or provider sent by the client', async () => {
    session.userId = users.admin
    const { paymentId } = await insertBooking(db, tenant)
    const forged = payload(100_000, { status: 'paid', paidMinor: 5_000_000, provider: 'paystack', kind: 'refund' })
    expect(await request('POST', url(`/payments/${paymentId}/transactions`), forged)).toMatchObject({
      status: 201, body: { status: 'partially_paid', paidMinor: 100_000, transactions: [{ kind: 'payment', provider: 'manual', recordedByName: 'admin' }] }
    })
    expect(await request('POST', url(`/payments/${paymentId}/refunds`), payload(100_000))).toMatchObject({ status: 201, body: { status: 'refunded' } })
    expect(await request('GET', url('/payments?status=refunded'))).toMatchObject({ status: 200, body: { total: 1 } })
    expect(await request('GET', url('/analytics?range=today'))).toMatchObject({ status: 200, body: { totals: { revenueMinor: 0 } } })
  })

  it.each([
    ['the card method', { method: 'card' }], ['a zero amount', { amountMinor: 0 }], ['a fractional amount', { amountMinor: 10.5 }],
    ['a missing idempotency key', { idempotencyKey: undefined }]
  ])('rejects %s', async (_case, override) => {
    session.userId = tenant.owner.id
    const { paymentId } = await insertBooking(db, tenant)
    expect(await request('POST', url(`/payments/${paymentId}/transactions`), payload(100, override))).toMatchObject({ status: 422, body: { data: { code: 'VALIDATION_FAILED' } } })
  })
})
