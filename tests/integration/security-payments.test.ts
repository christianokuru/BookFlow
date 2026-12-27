import { createHmac, randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

// Paused for customers, but it has to keep working: money already on its way is still recorded.
vi.mock('../../shared/utils/features', () => ({ BOOKING_PAYMENTS: true }))

const WEBHOOK_SECRET = 'whsec_security_test'
const paystack = await startFakePaystack()
afterAll(paystack.close)
const { db, call, cookieFor } = await createSecurityApp({
  PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url, PAYSTACK_WEBHOOK_SECRET: WEBHOOK_SECRET
})
const day = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3 })
let hour = 9

/** A business that takes online payments, and a customer sent to pay a deposit. */
async function payingCustomer() {
  const seed = await seedBusiness(db, { planId: 'business' })
  const cookie = await cookieFor(seed.owner.id)
  const base = `/api/businesses/${seed.businessId}`
  await call('PUT', `${base}/payout-account`, { cookie, body: { bankCode: '058', accountNumber: '0123456789' } })
  const { json: created } = await call('POST', `/api/public/${seed.business.slug}/bookings`, {
    body: {
      serviceId: seed.service.id, startsAt: day.set({ hour: hour++ % 8 + 9 }).toUTC().toISO(), idempotencyKey: randomUUID(),
      customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }
    }
  })
  const link = `/api/public/bookings/${created.token}`
  const pay = (body: object) => call('POST', `${link}/pay`, { body })
  const { json: { url } } = await pay({ pay: 'deposit' })
  const reference = url.split('/').at(-1) as string
  return { ...seed, base, cookie, pay, reference, transaction: paystack.transactions.get(reference)!, paid: async () => (await call('GET', link)).json.paidMinor }
}

const eventFor = (reference: string) => JSON.stringify({ event: 'charge.success', data: { reference, status: 'success', amount: 2_000_000, currency: 'NGN' } })
const legacy = (raw: string, key = PAYSTACK_SECRET_KEY) => ({ 'x-paystack-signature': createHmac('sha512', key).update(raw).digest('hex') })
const current = (raw: string, age = 0) => {
  const time = Math.floor(Date.now() / 1000) - age
  return { 'paystack-signature': `t=${time},v1=whk_1:${createHmac('sha512', WEBHOOK_SECRET).update(`${time}.${raw}`).digest('hex')}` }
}
const deliver = (raw: string, headers: Record<string, string> = {}) => call('POST', '/api/webhooks/paystack', { origin: null, raw, headers })

describe('payment webhook', () => {
  it('refuses unsigned, forged, altered and replayed deliveries', async () => {
    const { reference, transaction, paid } = await payingCustomer()
    transaction.status = 'success'
    const event = eventFor(reference)
    for (const headers of [{}, legacy(event, 'guess'), legacy(`${event} `), current(event, 600)]) {
      expect((await deliver(event, headers as Record<string, string>)).status).toBe(401)
    }
    expect(await paid()).toBe(0)
  })

  it('does not believe even a signed event without asking the gateway', async () => {
    const { reference, transaction, paid } = await payingCustomer()
    const event = eventFor(reference)
    expect((await deliver(event, current(event))).status).toBe(200)
    expect(await paid()).toBe(0)
    Object.assign(transaction, { status: 'success', amount: 100 })
    expect((await deliver(event, current(event))).status).toBe(200)
    expect(await paid()).toBe(0)
  })

  it('credits once with either signature, and ignores what is not ours', async () => {
    const { reference, transaction, paid } = await payingCustomer()
    transaction.status = 'success'
    const event = eventFor(reference)
    const results = await Promise.all([deliver(event, current(event)), deliver(event, legacy(event)), deliver(event, current(event))])
    expect(results.map(result => result.status)).toEqual([200, 200, 200])
    expect(await paid()).toBe(2_000_000)
    for (const other of [eventFor('another-shop-1'), '{"event":"transfer.success","data":{}}', 'not json']) {
      expect((await deliver(other, legacy(other))).status).toBe(200)
    }
  })

  it('asks for another delivery while the gateway cannot be reached', async () => {
    const { reference } = await payingCustomer()
    const event = eventFor(reference)
    paystack.setDown(true)
    const { status } = await deliver(event, current(event))
    paystack.setDown(false)
    expect(status).toBe(502)
  })
})

describe('checkout', () => {
  it('takes no amount from the browser', async () => {
    const { pay, transaction } = await payingCustomer()
    expect(transaction.amount).toBe(2_000_000)
    const { json } = await pay({ pay: 'balance', amountMinor: 100, currency: 'GHS', platformFeeMinor: 0 })
    expect(paystack.transactions.get(json.url.split('/').at(-1))).toMatchObject({ amount: 5_000_000, currency: 'NGN' })
    expect((await pay({ pay: 'one naira' })).status).toBe(422)
  })

  it('returning proves nothing, and redirects only within the app', async () => {
    const { reference, paid } = await payingCustomer()
    const back = await call('GET', `/api/checkout/return?reference=${reference}&status=success&trxref=${reference}`)
    expect(back.status).toBe(302)
    expect(back.headers.get('location')).toMatch(/^\/booking\/[\w.-]+\?payment=unpaid$/)
    expect(await paid()).toBe(0)
    for (const query of ['', '?reference=https://evil.example', `?reference=${reference}&reference=${reference}`]) {
      expect((await call('GET', `/api/checkout/return${query}`)).headers.get('location')).toBe('/')
    }
  })

  it('never shows gateway identifiers or a full account number', async () => {
    const { base, cookie, business } = await payingCustomer()
    const { text } = await call('GET', `${base}/payout-account`, { cookie })
    expect(text).toContain('6789')
    expect(text).not.toMatch(/0123456789|ACCT_/)
    expect((await call('GET', `/api/public/${business.slug}`)).text).not.toMatch(/6789|ACCT_|ADA BEAUTY LTD/)
  })

  it('limits bank account lookups', async () => {
    const { base, cookie } = await payingCustomer()
    const look = () => call('POST', `${base}/payout-account/resolve`, { cookie, body: { bankCode: '058', accountNumber: '0123456789' } })
    // Connecting the account used the first of twenty.
    for (let i = 0; i < 19; i++) expect((await look()).json).toEqual({ accountName: 'ADA BEAUTY LTD' })
    expect((await look()).status).toBe(429)
  })
})
