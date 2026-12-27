import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { eq, sql } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { purgeUnsentPhotos } from '../../server/modules/verification/photos'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

const OPERATOR = `operator-${randomUUID()}@test.local`
const paystack = await startFakePaystack()
afterAll(paystack.close)
const { db, call, cookieFor, inbox } = await createSecurityApp({
  PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url, OPERATOR_EMAILS: ` ${OPERATOR.toUpperCase()} ,`
})
const [operator] = await db.insert(s.user).values({ name: 'Operator', email: OPERATOR, emailVerified: true }).returning()
const operatorCookie = await cookieFor(operator!.id)

const PNG = (text: string) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), Buffer.from(text)])
const DETAILS = { legalName: 'Adaeze Obi', idType: 'nin', profileUrl: 'https://instagram.com/adabeauty', registrationNumber: '' }

async function tenant() {
  const seed = await seedBusiness(db)
  const cookie = await cookieFor(seed.owner.id)
  const base = `/api/businesses/${seed.businessId}`
  const own = (method: string, path = '', options: object = {}) => call(method, `${base}/verification${path}`, { cookie, ...options })
  const pay = async (status = 'success') => {
    const { json } = await own('POST', '/checkout')
    const reference = json.url.split('/').at(-1) as string
    paystack.transactions.get(reference)!.status = status
    return { reference, back: (await call('GET', `/api/checkout/return?reference=${reference}`)).headers.get('location') }
  }
  const photo = (kind: string, raw: BodyInit = PNG(kind)) => own('PUT', `/photos/${kind}`, { raw })
  const send = (over = {}) => own('POST', '', { body: { ...DETAILS, ...over } })
  const submit = async () => {
    await pay()
    await photo('id')
    await photo('selfie')
    expect((await send()).json).toMatchObject({ status: 'submitted', canSubmit: false })
  }
  const isVerified = async () => (await call('GET', `/api/public/${seed.business.slug}`)).json.verified as boolean
  return { ...seed, cookie, base, own, pay, photo, send, submit, isVerified }
}
type Tenant = Awaited<ReturnType<typeof tenant>>

const reviews = async () => (await call('GET', '/api/admin/verifications', { cookie: operatorCookie })).json as { businessId: string, submittedAt: string, photos: string[] }[]
const reviewOf = async (t: Tenant) => (await reviews()).find(review => review.businessId === t.businessId)!
const decide = async (t: Tenant, decision: string, note: string | null = null, over = {}) => call('POST', `/api/admin/verifications/${t.businessId}/decision`, {
  cookie: operatorCookie, body: { decision, note, submittedAt: (await reviewOf(t))?.submittedAt ?? new Date().toISOString(), ...over }
})
const photosOf = (t: Tenant) => db.select().from(s.verificationPhotos).where(eq(s.verificationPhotos.businessId, t.businessId))

describe('getting verified', () => {
  it('goes from payment to a badge that customers see', async () => {
    const t = await tenant()
    expect((await t.own('GET')).json).toMatchObject({ available: true, status: 'none', feeMinor: 500_000, canSubmit: false, hasBadge: false })
    const { reference, back } = await t.pay()
    expect(back).toBe('/dashboard/settings/verification?payment=paid')
    expect(paystack.transactions.get(reference)).toMatchObject({ amount: 500_000, currency: 'NGN' })
    expect(paystack.transactions.get(reference)).not.toHaveProperty('subaccount', expect.any(String))
    expect((await t.photo('id')).json).toMatchObject({ photos: ['id'], canSubmit: true })
    expect((await t.send()).status).toBe(422) // one photo is missing
    await t.photo('selfie')
    await t.send()
    expect((await inbox(OPERATOR)).at(-1)!.text).toContain('/admin')
    expect(await t.isVerified()).toBe(false)

    expect(await reviewOf(t)).toMatchObject({ status: 'submitted', legalName: 'Adaeze Obi', photos: ['id', 'selfie'], registrationNumber: null })
    expect((await decide(t, 'approve')).status).toBe(200)
    expect(await t.isVerified()).toBe(true)
    expect((await t.own('GET')).json).toMatchObject({ status: 'approved', hasBadge: true, photos: [] })
    expect((await inbox(t.owner.email)).at(-1)!.subject).toContain('is verified')

    const { json } = await call('POST', `/api/public/${t.business.slug}/bookings`, {
      body: {
        serviceId: t.service.id, startsAt: DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3, hours: 10 }).toUTC().toISO(),
        idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }
      }
    })
    expect(json.booking.business.verified).toBe(true)
    // Nothing about the person behind it is public.
    expect(JSON.stringify(json) + (await call('GET', `/api/public/${t.business.slug}`)).text).not.toMatch(/Adaeze|instagram/)
    const { rows } = await db.execute(sql`SELECT recipient FROM email_notifications WHERE business_id = ${t.businessId}`)
    expect(JSON.stringify(rows)).not.toContain(OPERATOR)
  })

  it('takes nothing without a payment, and the fee only once', async () => {
    const t = await tenant()
    expect((await t.photo('id')).status).toBe(409)
    expect((await t.send()).status).toBe(409)
    expect((await t.pay('abandoned')).back).toContain('payment=unpaid')
    expect((await t.own('GET')).json.status).toBe('none')
    await t.pay()
    expect((await t.own('POST', '/checkout')).status).toBe(409)
    expect(await t.isVerified()).toBe(false)
  })

  it('can be sent again without paying when something is missing', async () => {
    const t = await tenant()
    await t.submit()
    expect((await decide(t, 'return')).status).toBe(422) // a reason is required
    expect((await decide(t, 'return', 'The ID is blurred.')).status).toBe(200)
    expect((await t.own('GET')).json).toMatchObject({ status: 'details_needed', note: 'The ID is blurred.', canSubmit: true, photos: [], legalName: 'Adaeze Obi' })
    expect((await inbox(t.owner.email)).at(-1)!.text).toContain('The ID is blurred.')
    await t.photo('id')
    await t.photo('selfie')
    expect((await t.send()).json).toMatchObject({ status: 'submitted', note: null })
  })

  it('ends with a refusal that only the operator can reopen', async () => {
    const t = await tenant()
    await t.submit()
    await decide(t, 'refuse', 'The ID belongs to someone else.')
    for (const attempt of [t.photo('id'), t.send(), t.own('POST', '/checkout')]) expect((await attempt).status).toBe(409)
    expect((await decide(t, 'approve')).status).toBe(409)
    expect((await decide(t, 'return', 'Try again.')).status).toBe(200)
    expect((await t.own('GET')).json.canSubmit).toBe(true)
  })
})

describe('the badge', () => {
  const approved = async () => {
    const t = await tenant()
    await t.submit()
    await decide(t, 'approve')
    return t
  }
  const rename = (t: Tenant, name: string) => call('PATCH', t.base, { cookie: t.cookie, body: { name } })

  it('does not move to another name', async () => {
    const t = await approved()
    expect((await rename(t, 'Famous Studio')).status).toBe(200)
    expect(await t.isVerified()).toBe(false)
    expect((await t.own('GET')).json).toMatchObject({ status: 'approved', hasBadge: false, canSubmit: true })
    await rename(t, 'Ada Beauty')
    expect(await t.isVerified()).toBe(true)
    expect((await t.photo('id')).status).toBe(409)
  })

  it('is lost when the name changes between sending and approval', async () => {
    const t = await tenant()
    await t.submit()
    await rename(t, 'Famous Studio')
    await decide(t, 'approve')
    expect(await t.isVerified()).toBe(false)
  })

  it('goes when the person who was checked is no longer an owner, or when it is taken away', async () => {
    const t = await approved()
    await db.update(s.memberships).set({ role: 'admin' }).where(eq(s.memberships.userId, t.owner.id))
    expect(await t.isVerified()).toBe(false)
    const other = await approved()
    expect((await decide(other, 'refuse', 'Reported for fraud.')).status).toBe(200)
    expect(await other.isVerified()).toBe(false)
  })

  it('cannot be imitated in a business name', async () => {
    const t = await tenant()
    for (const name of ['Ada Beauty ✅', 'Ada ✔️ Studio', 'Verified Ada Beauty']) expect((await rename(t, name)).status, name).toBe(422)
  })
})

describe('the operator\'s side', () => {
  it('does not exist for anyone else', async () => {
    const t = await tenant()
    await t.submit()
    const { submittedAt } = await reviewOf(t)
    const [unconfirmed] = await db.insert(s.user).values({ name: 'Fake', email: `x-${OPERATOR}`, emailVerified: true }).returning()
    const others = [undefined, t.cookie, await cookieFor(unconfirmed!.id)]
    const path = `/api/admin/verifications/${t.businessId}`
    for (const cookie of others) {
      const expected = cookie ? 404 : 401
      expect((await call('GET', '/api/admin/verifications', { cookie })).status).toBe(expected)
      expect((await call('GET', `${path}/photos/id`, { cookie })).status).toBe(expected)
      expect((await call('POST', `${path}/decision`, { cookie, body: { decision: 'approve', submittedAt } })).status).toBe(expected)
    }
    expect((await call('GET', '/api/me', { cookie: t.cookie })).json.isOperator).toBe(false)
    expect((await call('GET', '/api/me', { cookie: operatorCookie })).json.isOperator).toBe(true)
    // An address nobody has confirmed proves nothing.
    await db.update(s.user).set({ emailVerified: false }).where(eq(s.user.id, operator!.id))
    expect((await call('GET', '/api/admin/verifications', { cookie: operatorCookie })).status).toBe(404)
    await db.update(s.user).set({ emailVerified: true }).where(eq(s.user.id, operator!.id))
    expect(await t.isVerified()).toBe(false)
  })

  it('cannot approve details that were sent after the page was opened', async () => {
    const t = await tenant()
    await t.submit()
    expect((await decide(t, 'approve', null, { submittedAt: '2026-01-01T00:00:00.000Z' })).status).toBe(409)
    expect(await t.isVerified()).toBe(false)
  })

  it('accepts only links to web pages', async () => {
    const t = await tenant()
    await t.pay()
    await t.photo('id')
    await t.photo('selfie')
    for (const profileUrl of ['javascript:alert(1)//x.com', 'data:text/html,x', 'instagram.com/ada', 'http://localhost/x', '']) {
      expect((await t.send({ profileUrl })).status, profileUrl).toBe(422)
    }
  })
})

describe('identity photos', () => {
  it('are encrypted, shown to the operator only and deleted with the decision', async () => {
    const t = await tenant()
    await t.submit()
    const stored = await photosOf(t)
    expect(stored).toHaveLength(2)
    for (const { data } of stored) expect(Buffer.from(data).includes(Buffer.from([0x89, 0x50, 0x4E, 0x47]))).toBe(false)
    const shown = await call('GET', `/api/admin/verifications/${t.businessId}/photos/selfie`, { cookie: operatorCookie })
    expect(shown.text).toContain('selfie')
    expect(shown.headers.get('content-type')).toBe('image/png')
    expect(shown.headers.get('cache-control')).toBe('no-store')

    // Swapping rows in the database does not pass one photo off as another.
    await db.update(s.verificationPhotos).set({ data: stored[0]!.data }).where(eq(s.verificationPhotos.businessId, t.businessId))
    const statuses = await Promise.all(['id', 'selfie'].map(kind =>
      call('GET', `/api/admin/verifications/${t.businessId}/photos/${kind}`, { cookie: operatorCookie }).then(response => response.status)))
    expect(statuses.sort()).toEqual([200, 500])

    await decide(t, 'approve')
    expect(await photosOf(t)).toEqual([])
    expect((await call('GET', `/api/admin/verifications/${t.businessId}/photos/id`, { cookie: operatorCookie })).status).toBe(404)
  })

  it('must be images of a reasonable size', async () => {
    const t = await tenant()
    await t.pay()
    expect((await t.photo('id', '<svg onload="alert(1)">')).status).toBe(422)
    expect((await t.photo('id', Buffer.concat([PNG(''), Buffer.alloc(513 * 1024)]))).status).toBe(413)
    expect((await t.photo('passport')).status).toBe(404)
  })

  it('are deleted after a day when the form is never sent', async () => {
    const [unsent, sent] = [await tenant(), await tenant()]
    await unsent.pay()
    await unsent.photo('id')
    await sent.submit()
    await db.update(s.verificationPhotos).set({ createdAt: new Date(Date.now() - 25 * 3_600_000) })
    await purgeUnsentPhotos(db)
    expect(await photosOf(unsent)).toEqual([])
    expect(await photosOf(sent)).toHaveLength(2)
  })
})
