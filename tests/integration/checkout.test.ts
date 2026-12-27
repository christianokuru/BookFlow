import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { createBookingToken } from '../../server/lib/crypto'
import { activatePlan } from '../../server/modules/billing/activate'
import { getPublicBooking, payPublicBooking } from '../../server/modules/bookings/public'
import { startPlanCheckout } from '../../server/modules/checkout/start'
import { confirmCheckout, reconcileCheckouts, resolveReturn, settleCharge } from '../../server/modules/checkout/settle'
import type { VerifiedCharge } from '../../server/modules/payments/providers/types'
import { getPayment, recordPayment, recordRefund } from '../../server/modules/payments/service'
import { getPayoutAccount, removePayoutAccount, savePayoutAccount } from '../../server/modules/payouts/service'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { createTestContext, seedBusiness } from '../helpers/context'
import { entry, insertBooking, type Tenant } from './payments-fixtures'

// Paused for customers, but it has to keep working: money already on its way is still recorded.
vi.mock('../../shared/utils/features', () => ({ BOOKING_PAYMENTS: true }))

const PRICE = 5_000_000
const DEPOSIT = 2_000_000
const paystack = await startFakePaystack()
const { ctx, db, close, flush } = createTestContext({ paystackSecretKey: PAYSTACK_SECRET_KEY, paystackBaseUrl: paystack.url })
const bank = { bankCode: '058', accountNumber: '0123456789' }

const connect = (tenant: Tenant) => savePayoutAccount(ctx, { businessId: tenant.businessId, userId: tenant.owner.id }, bank)
const tokenOf = (bookingId: string) => createBookingToken(bookingId, ctx.env.bookingLinkSecret)
const referenceOf = (url: string) => url.split('/').at(-1)!
const checkoutOf = async (url: string) => (await db.select().from(s.checkouts).where(eq(s.checkouts.reference, referenceOf(url))))[0]!
const emails = async (businessId: string) => {
  await flush()
  return db.select().from(s.emailNotifications).where(eq(s.emailNotifications.businessId, businessId))
}

let tenant: Tenant
beforeAll(async () => {
  tenant = await seedBusiness(db)
  await connect(tenant)
})
afterAll(async () => {
  await flush()
  await close()
  await paystack.close()
})

/** A booking with a checkout for its deposit, and the charge Paystack would report once it is paid. */
async function open(pay: 'deposit' | 'balance' = 'deposit', overrides: Parameters<typeof insertBooking>[2] = {}, owner = tenant) {
  const { booking, paymentId } = await insertBooking(db, owner, overrides)
  const { url } = await payPublicBooking(ctx, tokenOf(booking.id), pay)
  const { reference, amountMinor } = await checkoutOf(url)
  const charge: VerifiedCharge = {
    provider: 'paystack', reference, status: 'succeeded', amountMinor, currency: 'NGN', method: 'card', paidAt: new Date('2026-02-01T10:00:00Z')
  }
  return { booking, paymentId, url, reference, charge, totals: () => getPayment(db, owner.businessId, paymentId) }
}

describe('starting a booking checkout', () => {
  it('charges the deposit, sends it to the business and keeps the fee of its plan', async () => {
    const { reference, booking } = await open()
    expect(paystack.transactions.get(reference)).toMatchObject({
      amount: DEPOSIT, currency: 'NGN', email: booking.customerEmail, subaccount: expect.stringMatching(/^ACCT_/),
      transaction_charge: 20_000, bearer: 'subaccount', callback_url: 'http://localhost:3000/api/checkout/return'
    })
  })

  it('never takes more than five percent, and nothing on the highest plan', async () => {
    const small = await open('balance', { priceMinor: 100_000, depositMinor: 0 })
    expect(paystack.transactions.get(small.reference)!.transaction_charge).toBe(5_000)
    const top = await seedBusiness(db, { planId: 'business' })
    await connect(top)
    expect(paystack.transactions.get((await open('deposit', {}, top)).reference)!.transaction_charge).toBe(0)
  })

  it('leads back to the same page instead of opening a second payment', async () => {
    const { booking, url } = await open()
    expect((await payPublicBooking(ctx, tokenOf(booking.id), 'deposit')).url).toBe(url)
    expect((await payPublicBooking(ctx, tokenOf(booking.id), 'balance')).url).not.toBe(url)
  })

  it('charges only what is still owed', async () => {
    const { booking, paymentId } = await insertBooking(db, tenant)
    const pay = (kind: 'deposit' | 'balance') => payPublicBooking(ctx, tokenOf(booking.id), kind)
    const cash = (amount: number) => recordPayment(ctx, { businessId: tenant.businessId, userId: tenant.owner.id, paymentId, input: entry(amount) })
    await cash(500_000)
    expect((await checkoutOf((await pay('deposit')).url)).amountMinor).toBe(DEPOSIT - 500_000)
    await cash(DEPOSIT)
    await expect(pay('deposit')).rejects.toMatchObject({ code: 'CONFLICT' })
    await cash(PRICE - DEPOSIT - 500_000)
    await expect(pay('balance')).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('refuses cancelled bookings, forged links and businesses without a payout account', async () => {
    const cancelled = await insertBooking(db, tenant, { status: 'cancelled' })
    await expect(payPublicBooking(ctx, tokenOf(cancelled.booking.id), 'deposit')).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(payPublicBooking(ctx, `${cancelled.booking.id}.forged`, 'deposit')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const offline = await seedBusiness(db)
    const { booking } = await insertBooking(db, offline)
    await expect(payPublicBooking(ctx, tokenOf(booking.id), 'deposit')).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await getPublicBooking(ctx, tokenOf(booking.id))).toMatchObject({ canPayOnline: false })
  })

  it('reports an outage and can be tried again', async () => {
    const { booking } = await insertBooking(db, tenant)
    paystack.setDown(true)
    await expect(payPublicBooking(ctx, tokenOf(booking.id), 'deposit')).rejects.toMatchObject({ code: 'GATEWAY_UNAVAILABLE' })
    paystack.setDown(false)
    expect((await payPublicBooking(ctx, tokenOf(booking.id), 'deposit')).url).toContain('/pay/bf-')
  })
})

describe('settling a booking checkout', () => {
  it('counts no money until the charge is verified', async () => {
    const { charge, totals } = await open()
    expect(await settleCharge(ctx, { ...charge, status: 'failed' })).toBe('unpaid')
    expect(await settleCharge(ctx, { ...charge, status: 'pending' })).toBe('pending')
    expect(await totals()).toMatchObject({ status: 'unpaid', paidMinor: 0, transactions: [] })
    // The customer retried the declined card on the same page.
    expect(await settleCharge(ctx, charge)).toBe('paid')
    expect(await totals()).toMatchObject({
      status: 'partially_paid', paidMinor: DEPOSIT,
      transactions: [{ status: 'succeeded', method: 'card', provider: 'paystack', reference: charge.reference, occurredAt: '2026-02-01T10:00:00.000Z' }]
    })
  })

  it('credits a charge once, however many reports of it arrive together', async () => {
    const { charge, totals, booking } = await open()
    expect(await Promise.all([1, 2, 3, 4, 5].map(() => settleCharge(ctx, charge)))).toEqual(Array(5).fill('paid'))
    expect((await totals()).transactions).toHaveLength(1)
    expect((await emails(tenant.businessId)).filter(email => email.bookingId === booking.id && email.template === 'owner_payment_received')).toHaveLength(1)
  })

  it('rejects a different amount, currency, provider or reference', async () => {
    const { charge, totals } = await open()
    await expect(settleCharge(ctx, { ...charge, amountMinor: 100 })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(settleCharge(ctx, { ...charge, currency: 'GHS' })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(settleCharge(ctx, { ...charge, provider: 'flutterwave' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(settleCharge(ctx, { ...charge, reference: `bf-${randomUUID()}` })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await totals()).toMatchObject({ paidMinor: 0 })
  })

  it('confirms a pending booking only when the business confirms automatically and the deposit is covered', async () => {
    const auto = await seedBusiness(db, { settings: { autoConfirm: true } })
    await connect(auto)
    const status = async (id: string) => (await db.select().from(s.bookings).where(eq(s.bookings.id, id)))[0]!.status
    const automatic = await open('deposit', { status: 'pending' }, auto)
    await settleCharge(ctx, automatic.charge)
    expect(await status(automatic.booking.id)).toBe('confirmed')
    expect((await emails(auto.businessId)).map(email => email.template).sort()).toEqual(['booking_confirmed', 'owner_payment_received', 'owner_payout_changed'])

    const manual = await open('deposit', { status: 'pending' })
    await settleCharge(ctx, manual.charge)
    expect(await status(manual.booking.id)).toBe('pending')
  })

  it('records money that arrives after the booking was cancelled, so it can be refunded', async () => {
    const { booking, paymentId, charge } = await open()
    await db.update(s.bookings).set({ status: 'cancelled' }).where(eq(s.bookings.id, booking.id))
    expect(await settleCharge(ctx, charge)).toBe('paid')
    const refund = { businessId: tenant.businessId, userId: tenant.owner.id, paymentId, input: entry(DEPOSIT) }
    expect(await recordRefund(ctx, refund)).toMatchObject({ status: 'refunded' })
  })
})

describe('finding out about a payment', () => {
  it('believes the gateway, not the address the payer returns to', async () => {
    const { booking, reference, totals } = await open()
    const page = `/booking/${tokenOf(booking.id)}`
    expect(await resolveReturn(ctx, reference)).toBe(`${page}?payment=unpaid`)
    expect(await totals()).toMatchObject({ paidMinor: 0 })
    paystack.setDown(true)
    expect(await resolveReturn(ctx, reference)).toBe(`${page}?payment=pending`)
    paystack.setDown(false)
    paystack.transactions.get(reference)!.status = 'success'
    expect(await resolveReturn(ctx, reference)).toBe(`${page}?payment=paid`)
    expect(await totals()).toMatchObject({ paidMinor: DEPOSIT })
    expect(await resolveReturn(ctx, 'bf-unknown')).toBe('/')
    expect(await confirmCheckout(ctx, 'order-of-another-product')).toBeNull()
  })

  it('finds payments nobody reported, and only looks at each checkout a few times', async () => {
    const missed = await open()
    const recent = await open()
    for (const { reference } of [missed, recent]) paystack.transactions.get(reference)!.status = 'success'
    await db.update(s.checkouts).set({ createdAt: sql`now() - interval '12 minutes'` }).where(eq(s.checkouts.reference, missed.reference))
    const old = await open()
    await db.update(s.checkouts).set({ createdAt: sql`now() - interval '40 minutes'` }).where(eq(s.checkouts.reference, old.reference))
    expect(await reconcileCheckouts(ctx)).toEqual({ checked: 1, paid: 1 })
    expect(await missed.totals()).toMatchObject({ paidMinor: DEPOSIT })
    expect(await recent.totals()).toMatchObject({ paidMinor: 0 })
  })
})

describe('paying for a plan', () => {
  const buy = async (businessId: string, planId: 'starter' | 'professional') => {
    const { url } = await startPlanCheckout(ctx, { businessId, planId, email: 'owner@test.local' })
    paystack.transactions.get(referenceOf(url))!.status = 'success'
    expect(await resolveReturn(ctx, referenceOf(url))).toBe('/dashboard/billing?payment=paid')
    return referenceOf(url)
  }
  const subscription = async (businessId: string) => (await db.select().from(s.subscriptions).where(eq(s.subscriptions.businessId, businessId)))[0]!
  const invoices = (businessId: string) => db.select().from(s.subscriptionInvoices).where(eq(s.subscriptionInvoices.businessId, businessId))

  it('charges the list price to BookFlow, starts a month and writes one invoice', async () => {
    const { businessId } = await seedBusiness(db)
    const reference = await buy(businessId, 'starter')
    const transaction = paystack.transactions.get(reference)!
    expect(transaction).toMatchObject({ amount: 500_000, currency: 'NGN' })
    expect(transaction).not.toHaveProperty('subaccount')
    await confirmCheckout(ctx, reference)
    const { planId, status, currentPeriodEnd } = await subscription(businessId)
    expect({ planId, status }).toEqual({ planId: 'starter', status: 'active' })
    const days = (currentPeriodEnd!.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(27)
    expect(days).toBeLessThan(32)
    expect(await invoices(businessId)).toMatchObject([{ planId: 'starter', amountMinor: 500_000, status: 'paid', reference }])
  })

  it('adds a renewal to the end and turns unused time into time of equal value on another plan', async () => {
    const { businessId } = await seedBusiness(db)
    const now = new Date('2026-04-01T00:00:00Z')
    const activate = (planId: string, at: Date) =>
      db.transaction(tx => activatePlan(tx, { businessId, planId, amountMinor: 1, currency: 'NGN', reference: randomUUID() }, at))
    await activate('starter', now)
    await activate('starter', now)
    expect((await subscription(businessId)).currentPeriodEnd).toEqual(new Date('2026-06-01T00:00:00Z'))
    // 24 days of Starter at 5,000 are worth 10 days of Professional at 12,000.
    await activate('professional', new Date('2026-05-08T00:00:00Z'))
    expect(await subscription(businessId)).toMatchObject({ planId: 'professional', currentPeriodEnd: new Date('2026-06-18T00:00:00Z') })
    // An expired plan leaves nothing to carry over.
    await activate('starter', new Date('2026-07-01T00:00:00Z'))
    expect((await subscription(businessId)).currentPeriodEnd).toEqual(new Date('2026-08-01T00:00:00Z'))
  })

  it('sells a year for the price of ten months, and keeps it apart from a month', async () => {
    const { businessId } = await seedBusiness(db)
    const input = { businessId, planId: 'starter' as const, email: 'owner@test.local' }
    const month = await startPlanCheckout(ctx, input)
    const year = await startPlanCheckout(ctx, { ...input, months: 12 })
    expect(year.url).not.toBe(month.url)
    expect((await startPlanCheckout(ctx, { ...input, months: 12 })).url).toBe(year.url)
    const reference = referenceOf(year.url)
    expect(paystack.transactions.get(reference)).toMatchObject({ amount: 5_000_000 })
    paystack.transactions.get(reference)!.status = 'success'
    await confirmCheckout(ctx, reference)
    const days = ((await subscription(businessId)).currentPeriodEnd!.getTime() - Date.now()) / 86_400_000
    expect(Math.round(days)).toBeGreaterThanOrEqual(365)
    expect(days).toBeLessThan(367)
    expect(await invoices(businessId)).toMatchObject([{ planId: 'starter', amountMinor: 5_000_000, reference }])
  })

  it('does not charge for the free plan', async () => {
    await expect(startPlanCheckout(ctx, { businessId: tenant.businessId, planId: 'free', email: 'a@test.local' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})

describe('payout accounts', () => {
  it('keeps the bank\'s own account name and only the last digits, and tells the owner', async () => {
    const shop = await seedBusiness(db)
    expect(await connect(shop)).toMatchObject({
      unavailable: null, onlineFeeMinor: 20_000, account: { bankName: 'Guaranty Trust Bank', accountName: 'ADA BEAUTY LTD', accountLast4: '6789' }
    })
    const [stored] = await db.select().from(s.payoutAccounts).where(eq(s.payoutAccounts.businessId, shop.businessId))
    expect(JSON.stringify(stored)).not.toContain(bank.accountNumber)
    expect(await emails(shop.businessId)).toMatchObject([{ template: 'owner_payout_changed', recipient: shop.owner.email }])

    // A new account replaces the old one at the gateway, so open checkouts follow it.
    await savePayoutAccount(ctx, { businessId: shop.businessId, userId: shop.owner.id }, { bankCode: '044', accountNumber: '9876543210' })
    expect(paystack.subaccounts.get(stored!.subaccountCode)).toMatchObject({ settlement_bank: '044', account_number: '9876543210' })
    expect(await removePayoutAccount(ctx, shop.businessId)).toMatchObject({ account: null })
  })

  it('refuses accounts and banks that do not exist and currencies the gateway cannot pay out', async () => {
    const shop = await seedBusiness(db)
    const save = (input: typeof bank) => savePayoutAccount(ctx, { businessId: shop.businessId, userId: shop.owner.id }, input)
    await expect(save({ ...bank, accountNumber: '0000000000' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(save({ ...bank, bankCode: '999' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    const abroad = await seedBusiness(db, { business: { currency: 'GBP' } })
    await expect(connect(abroad)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await getPayoutAccount(ctx, abroad.businessId)).toMatchObject({ unavailable: 'currency', account: null })
  })
})
