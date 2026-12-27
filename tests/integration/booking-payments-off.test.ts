import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

/** Paystack is configured, the service asks for a deposit and a bank account was connected earlier. */
const paystack = await startFakePaystack()
afterAll(paystack.close)
const { db, call, cookieFor } = await createSecurityApp({ PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url })
const day = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 3 })
const bank = { bankCode: '058', accountNumber: '0123456789' }

let seed: Awaited<ReturnType<typeof seedBusiness>>
let cookie: string
let base: string
beforeEach(async () => {
  seed = await seedBusiness(db, { settings: { autoConfirm: true } })
  cookie = await cookieFor(seed.owner.id)
  base = `/api/businesses/${seed.businessId}`
  await db.insert(s.payoutAccounts).values({
    businessId: seed.businessId, provider: 'paystack', subaccountCode: `ACCT_${randomUUID()}`, bankName: 'GTBank', accountName: 'ADA', accountLast4: '6789'
  })
  paystack.transactions.clear()
})

const book = async () => (await call('POST', `/api/public/${seed.business.slug}/bookings`, {
  body: {
    serviceId: seed.service.id, startsAt: day.set({ hour: 10 }).toUTC().toISO(), idempotencyKey: randomUUID(),
    customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }
  }
})).json

describe('booking without paying', () => {
  it('asks for no deposit and does not hold the booking back for one', async () => {
    const { json: page } = await call('GET', `/api/public/${seed.business.slug}`)
    expect(page).toMatchObject({ onlinePayment: false, services: [{ priceMinor: 5_000_000, depositMinor: 0 }] })
    expect((await book()).booking).toMatchObject({ status: 'confirmed', depositMinor: 0, outstandingMinor: 5_000_000, canPayOnline: false })
    const [payment] = await db.select().from(s.payments).where(eq(s.payments.businessId, seed.businessId))
    expect(payment).toMatchObject({ depositMinor: 0, amountMinor: 5_000_000 })
  })

  it('refuses to start a payment, whatever is sent to the server', async () => {
    const { token } = await book()
    for (const pay of ['deposit', 'balance']) {
      expect((await call('POST', `/api/public/bookings/${token}/pay`, { body: { pay } })).status, pay).toBe(409)
    }
    expect(paystack.transactions.size).toBe(0)
    expect(await db.select().from(s.checkouts).where(eq(s.checkouts.businessId, seed.businessId))).toEqual([])
  })

  it('lets a business remove its bank account but not connect one', async () => {
    expect((await call('PUT', `${base}/payout-account`, { cookie, body: bank })).status).toBe(409)
    expect((await call('POST', `${base}/payout-account/resolve`, { cookie, body: bank })).status).toBe(409)
    expect((await call('GET', `${base}/payout-account/banks`, { cookie })).status).toBe(409)
    expect((await call('GET', `${base}/payout-account`, { cookie })).json).toMatchObject({ account: null, unavailable: 'not_configured' })
    expect((await call('DELETE', `${base}/payout-account`, { cookie })).status).toBe(200)
    expect(await db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.businessId, seed.businessId))).toEqual([])
  })

  it('still lets a business pay for its plan', async () => {
    const { status, json } = await call('POST', `${base}/subscription/checkout`, { cookie, body: { planId: 'starter' } })
    expect(status).toBe(200)
    expect(paystack.transactions.get(json.url.split('/').at(-1))).toMatchObject({ amount: 500_000 })
  })
})
