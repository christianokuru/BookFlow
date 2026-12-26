import { randomBytes, randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createApp, createRouter, toNodeListener, type EventHandler, type H3Event } from 'h3'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { releaseAppContext } from '../../server/lib/context'
import { createTestContext, seedBusiness } from '../helpers/context'

/** Real handlers over HTTP; only the session lookup is replaced: `x-user` names the signed-in user. */
vi.mock('../../server/lib/auth', () => ({
  getSession: async (event: H3Event) => {
    const id = event.headers.get('x-user')
    return id ? { user: { id, name: 'Tester', email: 'tester@test.local', emailVerified: true } } : null
  }
}))

const tenantRoutes = import.meta.glob<{ default: EventHandler }>([
  '../../server/api/businesses/[[]businessId[]]/{index,logo,media,settings,schedule}.*.ts',
  '../../server/api/businesses/[[]businessId[]]/{exceptions,blocked-periods,staff,members,invitations,services,customers}/**/*.ts'
])
const otherRoutes = import.meta.glob<{ default: EventHandler }>([
  '../../server/api/{me,slug-available}.get.ts', '../../server/api/businesses/index.post.ts', '../../server/api/invitations/*.ts',
  '../../server/api/public/[[]slug[]]/index.get.ts', '../../server/routes/media/*.ts'
])

/** Same file name rules as Nitro: `[id].delete.ts` handles DELETE /:id. */
function toRoute(file: string) {
  const [, path, method] = /server\/(?:routes\/)?(.+)\.(get|post|put|patch|delete)\.ts$/.exec(file)!
  return { method: method as 'get', path: `/${path!.replace(/\/index$/, '').replace(/\[(\w+)\]/g, ':$1')}` }
}

const { db, close } = createTestContext()
let server: Server
let base: string

beforeAll(async () => {
  vi.stubEnv('DATABASE_URL', process.env.TEST_FILE_DATABASE_URL!)
  const router = createRouter()
  for (const [file, load] of Object.entries({ ...tenantRoutes, ...otherRoutes })) {
    const { method, path } = toRoute(file)
    router[method](path, (await load()).default)
  }
  const app = createApp({ onAfterResponse: event => releaseAppContext(event), onError: (_error, event) => releaseAppContext(event) }).use(router)
  server = createServer(toNodeListener(app)).listen(0)
  await new Promise(resolve => server.once('listening', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterAll(async () => {
  await new Promise(resolve => server.close(resolve))
  vi.unstubAllEnvs()
  await close()
})

function request(method: string, path: string, options: { user?: string, json?: unknown, body?: BodyInit, type?: string } = {}) {
  return fetch(base + path, {
    method,
    headers: { ...(options.user && { 'x-user': options.user }), 'content-type': options.type ?? 'application/json' },
    body: options.json === undefined ? options.body : JSON.stringify(options.json)
  })
}
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), randomBytes(32)])

async function addMember(businessId: string, role: 'admin' | 'staff') {
  const [account] = await db.insert(s.user).values({ name: role, email: `${randomUUID()}@test.local` }).returning()
  await db.insert(s.memberships).values({ businessId, userId: account!.id, role })
  return account!.id
}

describe('every tenant route', () => {
  const routes = Object.keys(tenantRoutes).map(toRoute)
  const url = (path: string, businessId: string) => path.replace(':businessId', businessId).replace(/:\w+/g, () => randomUUID())

  it('covers the 35 endpoints documented in docs/API.md', () => expect(routes).toHaveLength(35))

  it('requires a session and hides the business from non-members', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    for (const { method, path } of routes) {
      const target = url(path, b.businessId)
      expect((await request(method.toUpperCase(), target)).status, `${method} ${path} signed out`).toBe(401)
      const response = await request(method.toUpperCase(), target, { user: a.owner.id })
      expect(response.status, `${method} ${path} as outsider`).toBe(404)
      expect(await response.json()).toMatchObject({ data: { message: 'Business not found.' } })
    }
  })

  it('gives staff read access and customer care, nothing else', async () => {
    const { businessId } = await seedBusiness(db)
    const user = await addMember(businessId, 'staff')
    for (const { method, path } of routes) {
      const { status } = await request(method.toUpperCase(), url(path, businessId), { user })
      const allowed = path.includes('/customers') || (method === 'get' && !path.endsWith('/members'))
      if (allowed) expect(status, `${method} ${path}`).not.toBe(403)
      else expect(status, `${method} ${path}`).toBe(403)
    }
  })
})

describe('images over HTTP', () => {
  it('ignores the claimed type and serves with locked-down headers', async () => {
    const { businessId, owner } = await seedBusiness(db)
    const bytes = png()
    const upload = await request('POST', `/api/businesses/${businessId}/media`, { user: owner.id, body: bytes, type: 'text/html' })
    expect(upload.status).toBe(201)
    const { url } = await upload.json() as { url: string }

    const image = await request('GET', url)
    expect(image.status).toBe(200)
    expect(Object.fromEntries(image.headers)).toMatchObject({
      'content-type': 'image/png',
      'cache-control': 'public, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': 'default-src \'none\''
    })
    expect(Buffer.from(await image.arrayBuffer()).equals(bytes)).toBe(true)
  })

  it('rejects SVG and oversized bodies', async () => {
    const { businessId, owner } = await seedBusiness(db)
    const put = (body: BodyInit) => request('PUT', `/api/businesses/${businessId}/logo`, { user: owner.id, body, type: 'image/png' })
    expect((await put('<svg xmlns="http://www.w3.org/2000/svg"/>')).status).toBe(422)
    expect((await put(Buffer.concat([png(), Buffer.alloc(512 * 1024)]))).status).toBe(413)
    expect((await put(png())).status).toBe(200)
  })

  it('is not cached when missing', async () => {
    for (const id of [randomUUID(), 'not-an-id']) {
      const response = await request('GET', `/media/${id}`)
      expect(response.status).toBe(404)
      expect(response.headers.get('cache-control')).toBeNull()
    }
  })
})

describe('account and public routes', () => {
  it('creates a business and finds it in /me and on its public page', async () => {
    const [account] = await db.insert(s.user).values({ name: 'Tester', email: `${randomUUID()}@test.local` }).returning()
    const user = account!.id
    const slug = `http-${randomUUID().slice(0, 8)}`
    const json = { name: 'Tester Cuts', category: 'barber', email: 'hi@test.local', slug, id: randomUUID(), logoAssetId: randomUUID() }
    expect((await request('POST', '/api/businesses', { json })).status).toBe(401)
    const created = await request('POST', '/api/businesses', { user, json })
    expect(created.status).toBe(201)
    const business = await created.json() as { id: string }
    expect(business.id).not.toBe(json.id)
    expect(await (await request('GET', '/api/me', { user })).json()).toMatchObject({ businesses: [{ businessId: business.id, role: 'owner' }] })
    expect(await (await request('GET', `/api/slug-available?slug=${slug}`, { user })).json()).toMatchObject({ available: false })
    expect(await (await request('GET', `/api/public/${slug}`)).json()).toMatchObject({ name: 'Tester Cuts', services: [], staff: [{ name: 'Tester' }] })
    const conflict = await request('POST', '/api/businesses', { user, json })
    expect(conflict.status).toBe(409)
    expect(await conflict.json()).toMatchObject({ data: { code: 'CONFLICT', fields: { slug: expect.any(String) } } })
  })

  it('answers deletes with 204 and no body', async () => {
    const { businessId, owner, service } = await seedBusiness(db)
    const response = await request('DELETE', `/api/businesses/${businessId}/services/${service.id}`, { user: owner.id })
    expect(response.status).toBe(204)
    expect(await response.text()).toBe('')
  })

  it('does not reveal anything for an unknown invitation', async () => {
    expect((await request('GET', `/api/invitations/${'x'.repeat(43)}`)).status).toBe(404)
    expect((await request('POST', '/api/invitations/accept', { json: { token: 'x'.repeat(43) } })).status).toBe(401)
  })
})
