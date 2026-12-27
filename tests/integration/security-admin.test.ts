import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { runNotificationCycle } from '../../server/modules/notifications/cycle'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'
import { insertBooking } from './payments-fixtures'

const OPERATOR = `operator-${randomUUID()}@test.local`
const paystack = await startFakePaystack()
afterAll(paystack.close)
const { db, ctx, call, routes, cookieFor, createUser, inbox } = await createSecurityApp({
  PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url, OPERATOR_EMAILS: OPERATOR
})
const [operator] = await db.insert(s.user).values({ name: 'Operator', email: OPERATOR, emailVerified: true }).returning()
const operatorCookie = await cookieFor(operator!.id)

const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY)
const admin = (method: string, path: string, body?: unknown) => call(method, `/api/admin${path}`, { cookie: operatorCookie, body })
const vendor = async (id: string) => (await admin('GET', `/businesses/${id}`)).json
const overview = async () => (await admin('GET', '/overview')).json
type Seed = Awaited<ReturnType<typeof seedBusiness>>

/** Unique names keep vendors of other tests out of a search. */
const seed = (business: object = {}, more: object = {}) => seedBusiness(db, { business: { name: `Vendor ${randomUUID().slice(0, 8)}`, ...business }, ...more })
const book = async (t: Seed, days: number[]) => { for (const day of days) await insertBooking(db, t, { createdAt: ago(day) }) }
const inSegment = async (segment: string, t: Seed) =>
  (await admin('GET', `/businesses?segment=${segment}&search=${encodeURIComponent(t.business.name)}`)).json.items.length === 1
const onlineBooking = (t: Seed) => ({
  serviceId: t.service.id, startsAt: DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3, hours: 10 }).toUTC().toISO(),
  idempotencyKey: randomUUID(), customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }
})

describe('the admin API', () => {
  it('does not exist for anyone but the operator', async () => {
    const t = await seed()
    const ownerCookie = await cookieFor(t.owner.id)
    const adminRoutes = routes.map(route => route.split(' ') as [string, string]).filter(([, path]) => path.startsWith('/api/admin/'))
    expect(adminRoutes.length).toBeGreaterThanOrEqual(11)
    for (const [method, path] of adminRoutes) {
      const url = path.replace(':businessId', t.businessId).replace(':kind', 'id')
      const body = method === 'GET' ? undefined : { reason: 'Because I can', body: 'x', planId: 'business', months: 12, payment: 'gift' }
      expect((await call(method, url, { body })).status, path).toBe(401)
      expect((await call(method, url, { body, cookie: ownerCookie })).status, path).toBe(404)
    }
    const [business] = await db.select().from(s.businesses).where(eq(s.businesses.id, t.businessId))
    expect(business!.suspendedAt).toBeNull()
    expect(await db.select().from(s.operatorActions).where(eq(s.operatorActions.businessId, t.businessId))).toEqual([])
  })

  it('shows totals but nothing about customers', async () => {
    const t = await seed()
    const { customer } = await insertBooking(db, t, { customerName: 'Secret Customer', customerNote: 'Private note' })
    const [all, one, list] = [await admin('GET', '/overview'), await admin('GET', `/businesses/${t.businessId}`), await admin('GET', '/businesses')]
    expect(one.json).toMatchObject({ allTime: { bookings: 1, customers: 1, upcoming: 1 }, owner: { email: t.owner.email } })
    for (const { status, text } of [all, one, list]) {
      expect(status).toBe(200)
      expect(text).not.toMatch(/Secret Customer|Private note|tokenHash|password/)
      expect(text).not.toContain(customer.email)
    }
  })
})

describe('suspending a vendor', () => {
  it('takes the vendor offline, tells everyone concerned and can be undone', async () => {
    const t = await seed({}, { settings: { autoConfirm: true } })
    const cookie = await cookieFor(t.owner.id)
    const page = `/api/public/${t.business.slug}`
    const { token } = (await call('POST', `${page}/bookings`, { body: onlineBooking(t) })).json
    const path = `/businesses/${t.businessId}/suspension`

    expect((await admin('POST', path, { reason: '' })).status).toBe(422)
    expect((await admin('POST', path, { reason: 'Took money and vanished.' })).json).toMatchObject({ suspended: true, suspendedReason: 'Took money and vanished.' })
    expect((await admin('POST', path, { reason: 'Again, again.' })).status).toBe(409)
    expect((await inbox(t.owner.email)).at(-1)!.text).toContain('Took money and vanished.')

    // Offline to the public, by every way in.
    const from = DateTime.now().plus({ days: 2 }).toISODate()
    expect((await call('GET', page)).status).toBe(404)
    expect((await call('GET', `${page}/availability?serviceId=${t.service.id}&from=${from}&to=${from}`)).status).toBe(404)
    expect((await call('POST', `${page}/bookings`, { body: onlineBooking(t) })).status).toBe(404)
    // A customer keeps their booking page, is warned, and can still get out.
    const booking = await call('GET', `/api/public/bookings/${token}`)
    expect(booking.json).toMatchObject({ canReschedule: false, canPayOnline: false, business: { suspended: true, verified: false } })
    expect(booking.text).not.toContain('vanished')
    expect((await call('POST', `/api/public/bookings/${token}/reschedule`, { body: { startsAt: onlineBooking(t).startsAt } })).status).toBe(403)
    expect((await call('POST', `/api/public/bookings/${token}/cancel`, { body: {} })).status).toBe(200)

    // The vendor sees why and keeps their records, but cannot trade, pay or start over.
    const me = (await call('GET', '/api/me', { cookie })).json
    expect(me.businesses[0].suspendedReason).toBe('Took money and vanished.')
    const base = `/api/businesses/${t.businessId}`
    expect((await call('GET', `${base}/bookings`, { cookie })).status).toBe(200)
    expect((await call('POST', `${base}/bookings`, { cookie, body: onlineBooking(t) })).status).toBe(403)
    expect((await call('POST', `${base}/subscription/checkout`, { cookie, body: { planId: 'starter' } })).status).toBe(403)
    expect((await call('POST', '/api/businesses', { cookie, body: { name: 'New Name', slug: `new-${randomUUID().slice(0, 8)}`, category: 'beauty', email: 'a@test.local' } })).status).toBe(403)
    expect((await call('PATCH', base, { cookie, body: { suspendedAt: null, suspendedReason: null } })).json.suspendedAt).toBeUndefined()
    expect((await vendor(t.businessId)).suspended).toBe(true)

    expect((await admin('DELETE', path)).json).toMatchObject({ suspended: false, suspendedReason: null })
    expect((await admin('DELETE', path)).status).toBe(409)
    expect((await call('GET', page)).status).toBe(200)
    expect((await call('POST', `${page}/bookings`, { body: onlineBooking(t) })).status).toBe(201)
    expect((await vendor(t.businessId)).history.map((entry: { action: string }) => entry.action)).toEqual(['reinstated', 'suspended'])
  })

  it('stops reminders that would send customers to them', async () => {
    const [bad, good] = [await seed(), await seed()]
    for (const t of [bad, good]) await insertBooking(db, t, { startsAt: new Date(Date.now() + 5 * 3_600_000), createdAt: ago(1) })
    await admin('POST', `/businesses/${bad.businessId}/suspension`, { reason: 'Reported for fraud.' })
    await runNotificationCycle(ctx)
    const reminded = async (t: Seed) => (await db.select().from(s.emailNotifications).where(eq(s.emailNotifications.businessId, t.businessId)))
      .filter(email => email.template === 'booking_reminder').length
    expect([await reminded(bad), await reminded(good)]).toEqual([0, 1])
  })
})

describe('changing a plan', () => {
  it('gives one away without an invoice, or records a transfer once', async () => {
    const t = await seed()
    const path = `/businesses/${t.businessId}/plan`
    const before = (await overview()).totals.incomeMinor
    const gift = await admin('POST', path, { planId: 'starter', months: 1, payment: 'gift' })
    expect(gift.json).toMatchObject({ planId: 'starter', payments: [], allTime: { paidToUsMinor: 0 }, subscription: { invoices: [] } })
    expect((await inbox(t.owner.email)).at(-1)!.subject).toContain('is now on Starter')

    const reference = `TRF-${randomUUID()}`
    expect((await admin('POST', path, { planId: 'starter', months: 2, payment: 'transfer' })).status).toBe(422)
    const paid = await admin('POST', path, { planId: 'starter', months: 2, payment: 'transfer', reference, amountMinor: 1 })
    expect(paid.json).toMatchObject({ allTime: { paidToUsMinor: 1_000_000 }, payments: [{ kind: 'plan', source: 'transfer', isTest: false, reference }] })
    // One month free, then the two that were paid for.
    expect(Math.round((Date.parse(paid.json.paidUntil) - Date.now()) / DAY)).toBeGreaterThan(85)
    expect((await admin('POST', path, { planId: 'starter', months: 2, payment: 'transfer', reference })).status).toBe(409)
    expect((await overview()).totals.incomeMinor - before).toBe(1_000_000)

    const year = await admin('POST', path, { planId: 'starter', months: 12, payment: 'transfer', reference: `TRF-${randomUUID()}` })
    expect(year.json.allTime.paidToUsMinor).toBe(1_000_000 + 5_000_000)

    expect((await admin('POST', path, { planId: 'free', payment: 'gift' })).json).toMatchObject({ planId: 'free', paidUntil: null })
    expect((await vendor(t.businessId)).history.map((entry: { note: string }) => entry.note)).toEqual([
      'Moved to Free', expect.stringContaining('Starter for 12 months, ₦50,000 by transfer'), expect.stringContaining(`by transfer, ref ${reference}`), 'Starter for 1 month, free of charge'
    ])
  })
})

describe('income', () => {
  it('keeps test payments apart, and lists payments that were never finished', async () => {
    const t = await seed()
    const cookie = await cookieFor(t.owner.id)
    const before = await overview()
    expect(before.testMode).toBe(true)
    const { url } = (await call('POST', `/api/businesses/${t.businessId}/verification/checkout`, { cookie })).json
    const reference = url.split('/').at(-1)
    await db.update(s.checkouts).set({ createdAt: ago(1) }).where(eq(s.checkouts.reference, reference))
    const unfinished = async () => (await admin('GET', '/payments?status=unfinished&pageSize=100')).json.items.filter((item: { vendor: { id: string } }) => item.vendor.id === t.businessId)
    expect(await unfinished()).toMatchObject([{ kind: 'badge', amountMinor: 500_000 }])

    paystack.transactions.get(reference)!.status = 'success'
    await call('GET', `/api/checkout/return?reference=${reference}`)
    expect(await unfinished()).toEqual([])
    expect((await vendor(t.businessId)).payments).toMatchObject([{ kind: 'badge', isTest: true, source: 'paystack' }])
    const after = await overview()
    expect(after.totals.testIncomeMinor - before.totals.testIncomeMinor).toBe(500_000)
    expect(after.totals.allIncomeMinor).toBe(before.totals.allIncomeMinor)

    // The same payment made with live keys counts, in the totals and on its day.
    await db.update(s.checkouts).set({ isTest: false }).where(eq(s.checkouts.reference, reference))
    const live = await overview()
    expect(live.totals.allIncomeMinor - before.totals.allIncomeMinor).toBe(500_000)
    const income = (data: typeof live) => data.trend.reduce((sum: number, day: { incomeMinor: number }) => sum + day.incomeMinor, 0)
    expect(income(live)).toBe(live.totals.incomeMinor)
  })
})

describe('vendors', () => {
  it('fall into the groups that need attention', async () => {
    const [busy, quiet, stuck, fresh, ending, lapsed] = [await seed(), await seed(), await seed({ createdAt: ago(3) }), await seed(), await seed(), await seed()]
    await book(busy, Array.from({ length: 24 }, () => 0))
    await book(quiet, [35, 36, 40, 50, 2])
    const setPlan = (t: Seed, days: number) => db.update(s.subscriptions).set({ planId: 'starter', currentPeriodEnd: ago(-days) }).where(eq(s.subscriptions.businessId, t.businessId))
    await setPlan(ending, 3)
    await setPlan(lapsed, -3)
    const groups = async (t: Seed) => {
      const found = await Promise.all(['paid', 'ending', 'upgrade', 'quiet', 'stuck', 'verified', 'suspended'].map(async segment => await inSegment(segment, t) ? segment : ''))
      return found.filter(Boolean)
    }
    expect(await groups(busy)).toEqual(['upgrade'])
    expect(await groups(quiet)).toEqual(['quiet'])
    expect(await groups(stuck)).toEqual(['stuck'])
    expect(await groups(fresh)).toEqual([])
    expect(await groups(ending)).toEqual(['paid', 'ending'])
    expect(await groups(lapsed)).toEqual(['ending'])
    // Counted the same way on the overview.
    const { segments, totals, plans } = await overview()
    for (const segment of Object.keys(segments)) {
      expect(segments[segment], segment).toBe((await admin('GET', `/businesses?segment=${segment}`)).json.total)
    }
    expect(plans.reduce((sum: number, plan: { vendors: number }) => sum + plan.vendors, 0)).toBe(totals.vendors)
    await admin('POST', `/businesses/${busy.businessId}/suspension`, { reason: 'Reported for fraud.' })
    expect(await groups(busy)).toEqual(['suspended'])
  })

  it('can be searched and sorted, with figures of their own', async () => {
    const tag = randomUUID().slice(0, 8)
    const [one, two] = [await seed({ name: `Zed ${tag}`, phone: '08031112222' }), await seed({ name: `Abi 100% ${tag}` })]
    await book(one, [1, 2, 40])
    const search = async (term: string, sort = 'newest') =>
      (await admin('GET', `/businesses?sort=${sort}&search=${encodeURIComponent(term)}`)).json.items.map((item: { id: string }) => item.id)
    expect(await search(tag)).toEqual([two.businessId, one.businessId])
    expect(await search(tag, 'name')).toEqual([two.businessId, one.businessId])
    expect(await search(tag, 'bookings')).toEqual([one.businessId, two.businessId])
    expect(await search(tag, 'activity')).toEqual([one.businessId, two.businessId])
    expect(await search(one.owner.email)).toEqual([one.businessId])
    expect(await search(`100% ${tag}`)).toEqual([two.businessId])
    expect(await search(`%${tag}`)).toEqual([])
    expect(await vendor(one.businessId)).toMatchObject({ newBookings: 2, previousBookings: 1, allTime: { bookings: 3 }, teamMembers: 1 })
  })

  it('keep a private history', async () => {
    const t = await seed()
    expect((await admin('POST', `/businesses/${t.businessId}/notes`, { body: 'Will upgrade on Friday' })).json.history).toMatchObject([{ action: 'note', note: 'Will upgrade on Friday', by: 'Operator' }])
    const cookie = await cookieFor(t.owner.id)
    for (const path of ['', '/settings', '/subscription', '/notifications']) {
      expect((await call('GET', `/api/businesses/${t.businessId}${path}`, { cookie })).text).not.toContain('Friday')
    }
    expect((await admin('GET', `/businesses/${randomUUID()}`)).status).toBe(404)
    expect((await call('GET', '/api/me', { cookie: (await createUser()).cookie })).json.isOperator).toBe(false)
  })
})
