import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { getPgError } from '../../server/lib/errors'
import { getPayment, getPaymentSummary, listPayments, recordPayment, recordRefund } from '../../server/modules/payments/service'
import { openProviderTransaction, settleProviderTransaction } from '../../server/modules/payments/settlement'
import type { VerifiedCharge } from '../../server/modules/payments/providers/types'
import { createTestContext, seedBusiness } from '../helpers/context'
import { entry, insertBooking, type Tenant } from './payments-fixtures'

const PRICE = 5_000_000
const { ctx, db, close } = createTestContext()
let tenant: Tenant
let other: Tenant
beforeAll(async () => {
  [tenant, other] = await Promise.all([seedBusiness(db), seedBusiness(db)])
})
afterAll(close)

const as = (t: Tenant, paymentId: string) => ({ businessId: t.businessId, userId: t.owner.id, paymentId })
const ledger = (paymentId: string) => db.select().from(s.paymentTransactions).where(eq(s.paymentTransactions.paymentId, paymentId))

describe('recording payments', () => {
  it('starts unpaid, or paid when the service is free', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    expect(await getPayment(db, tenant.businessId, paymentId)).toMatchObject({
      status: 'unpaid', amountMinor: PRICE, depositMinor: 2_000_000, outstandingMinor: PRICE, transactions: []
    })
    const free = await insertBooking(db, tenant, { priceMinor: 0, depositMinor: 0 })
    expect(await getPaymentSummary(db, tenant.businessId, free.booking.id)).toMatchObject({ status: 'paid', outstandingMinor: 0 })
  })

  it('moves from deposit to fully paid and keeps every entry', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    const occurredAt = '2026-01-05T09:00:00.000Z'
    const deposit = await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(2_000_000, { method: 'bank_transfer', reference: 'TRF-1', note: 'Deposit', occurredAt }) })
    expect(deposit).toMatchObject({ status: 'partially_paid', paidMinor: 2_000_000, outstandingMinor: 3_000_000 })
    expect(deposit.transactions).toEqual([expect.objectContaining({
      kind: 'payment', status: 'succeeded', provider: 'manual', method: 'bank_transfer', reference: 'TRF-1', note: 'Deposit', recordedByName: 'Ada Owner', occurredAt
    })])
    const full = await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(3_000_000) })
    expect(full).toMatchObject({ status: 'paid', paidMinor: PRICE, outstandingMinor: 0 })
    expect(full.transactions.map(t => t.amountMinor)).toEqual([3_000_000, 2_000_000])
  })

  it('rejects more than the outstanding balance and leaves the ledger untouched', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    await expect(recordPayment(ctx, { ...as(tenant, paymentId), input: entry(PRICE + 1) }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED', fields: { amountMinor: expect.any(String) } })
    expect(await ledger(paymentId)).toHaveLength(0)
  })

  it('lets only one of two simultaneous full payments through', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    const results = await Promise.allSettled([1, 2].map(() => recordPayment(ctx, { ...as(tenant, paymentId), input: entry(PRICE) })))
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await getPayment(db, tenant.businessId, paymentId)).toMatchObject({ paidMinor: PRICE, status: 'paid' })
    expect(await ledger(paymentId)).toHaveLength(1)
  })

  it('returns the same result when a request is repeated, even at the same time', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    const input = entry(1_000_000)
    const results = await Promise.all([1, 2, 3].map(() => recordPayment(ctx, { ...as(tenant, paymentId), input })))
    expect(new Set(results.map(r => r.transactions[0]!.id)).size).toBe(1)
    expect(results.every(r => r.paidMinor === 1_000_000)).toBe(true)
    expect(await ledger(paymentId)).toHaveLength(1)
  })

  it('does not reuse an idempotency key for another payment, kind or amount', async () => {
    const [first, second] = [await insertBooking(db, tenant), await insertBooking(db, tenant)]
    const input = entry(1_000_000)
    await recordPayment(ctx, { ...as(tenant, first.paymentId), input })
    await expect(recordPayment(ctx, { ...as(tenant, second.paymentId), input })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(recordRefund(ctx, { ...as(tenant, first.paymentId), input })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(recordPayment(ctx, { ...as(tenant, first.paymentId), input: { ...input, amountMinor: 5 } })).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await ledger(second.paymentId)).toHaveLength(0)
  })

  it('rejects future dates but tolerates a slightly fast clock', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    const at = (ms: number) => new Date(Date.now() + ms).toISOString()
    await expect(recordPayment(ctx, { ...as(tenant, paymentId), input: entry(100, { occurredAt: at(3_600_000) }) }))
      .rejects.toMatchObject({ code: 'VALIDATION_FAILED', fields: { occurredAt: expect.any(String) } })
    const saved = await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(100, { occurredAt: at(20_000) }) })
    expect(Date.parse(saved.transactions[0]!.occurredAt)).toBeLessThanOrEqual(Date.now())
  })
})

describe('refunds', () => {
  it('refunds in parts, never more than was paid', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    await expect(recordRefund(ctx, { ...as(tenant, paymentId), input: entry(1) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(2_000_000) })
    await expect(recordRefund(ctx, { ...as(tenant, paymentId), input: entry(2_000_001) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await recordRefund(ctx, { ...as(tenant, paymentId), input: entry(500_000) })).toMatchObject({ status: 'partially_paid', refundedMinor: 500_000 })
    await expect(recordRefund(ctx, { ...as(tenant, paymentId), input: entry(1_500_001) })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect(await recordRefund(ctx, { ...as(tenant, paymentId), input: entry(1_500_000) })).toMatchObject({ status: 'refunded', refundedMinor: 2_000_000 })
  })

  it('lets only one of two simultaneous full refunds through', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(PRICE) })
    const results = await Promise.allSettled([1, 2].map(() => recordRefund(ctx, { ...as(tenant, paymentId), input: entry(PRICE) })))
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(await getPayment(db, tenant.businessId, paymentId)).toMatchObject({ refundedMinor: PRICE, status: 'refunded' })
  })

  it('allows refunds but not payments once the booking is cancelled', async () => {
    const { booking, paymentId } = await insertBooking(db, tenant)
    await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(2_000_000) })
    await db.update(s.bookings).set({ status: 'cancelled' }).where(eq(s.bookings.id, booking.id))
    expect(await getPayment(db, tenant.businessId, paymentId)).toMatchObject({ outstandingMinor: 0 })
    await expect(recordPayment(ctx, { ...as(tenant, paymentId), input: entry(1_000) })).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await recordRefund(ctx, { ...as(tenant, paymentId), input: entry(2_000_000) })).toMatchObject({ status: 'refunded' })
  })
})

describe('tenant isolation', () => {
  it('treats another business\'s payment as not found everywhere', async () => {
    const { booking, paymentId } = await insertBooking(db, tenant)
    const command = { ...as(other, paymentId), input: entry(100) }
    await expect(getPayment(db, other.businessId, paymentId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(recordPayment(ctx, command)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(recordRefund(ctx, command)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await getPaymentSummary(db, other.businessId, booking.id)).toBeNull()
    expect((await listPayments(db, other.businessId, { page: 1, pageSize: 100 })).total).toBe(0)
    expect(await ledger(paymentId)).toHaveLength(0)
  })
})

describe('listing payments', () => {
  it('filters by status, local appointment date and search text', async () => {
    const shop = await seedBusiness(db)
    // 23:30 UTC on 9 March is 00:30 on 10 March in Lagos.
    const late = await insertBooking(db, shop, { startsAt: new Date('2026-03-09T23:30:00Z'), customerName: '100% Tolu', customerPhone: '08031234567' })
    const early = await insertBooking(db, shop, { startsAt: new Date('2026-03-09T10:00:00Z'), customerName: 'Chidi Obi' })
    await recordPayment(ctx, { ...as(shop, early.paymentId), input: entry(PRICE) })
    const ids = async (query: Partial<Parameters<typeof listPayments>[2]>) =>
      (await listPayments(db, shop.businessId, { page: 1, pageSize: 20, ...query })).items.map(item => item.id)

    expect(await ids({})).toEqual([late.paymentId, early.paymentId])
    expect(await ids({ status: 'paid' })).toEqual([early.paymentId])
    expect(await ids({ from: '2026-03-10', to: '2026-03-10' })).toEqual([late.paymentId])
    expect(await ids({ to: '2026-03-09' })).toEqual([early.paymentId])
    expect(await ids({ search: 'chidi' })).toEqual([early.paymentId])
    expect(await ids({ search: early.booking.reference.toLowerCase() })).toEqual([early.paymentId])
    expect(await ids({ search: '0803' })).toEqual([late.paymentId])
    // Wildcards are literal text.
    expect(await ids({ search: '%' })).toEqual([late.paymentId])
    expect(await ids({ search: '_' })).toEqual([])

    expect(await listPayments(db, shop.businessId, { page: 2, pageSize: 1 })).toMatchObject({
      total: 2, page: 2, pageSize: 1,
      items: [{ reference: early.booking.reference, bookingStatus: 'confirmed', customerName: 'Chidi Obi', serviceName: 'Bridal makeup', startsAt: '2026-03-09T10:00:00.000Z', bookingId: early.booking.id }]
    })
  })
})

describe('ledger immutability', () => {
  it('refuses to rewrite a settled entry in the database itself', async () => {
    const { paymentId } = await insertBooking(db, tenant)
    await recordPayment(ctx, { ...as(tenant, paymentId), input: entry(1_000) })
    const error = await db.execute(sql`UPDATE payment_transactions SET amount_minor = 1 WHERE payment_id = ${paymentId}`).then(() => null, e => e)
    expect(getPgError(error)?.code).toBe('23001')
    expect((await ledger(paymentId))[0]!.amountMinor).toBe(1_000)
  })
})

describe('gateway settlement', () => {
  const open = async (amountMinor = 2_000_000) => {
    const { booking, paymentId } = await insertBooking(db, tenant)
    const { reference, currency } = await openProviderTransaction(ctx, { businessId: tenant.businessId, paymentId, provider: 'paystack', amountMinor })
    const charge: VerifiedCharge = { provider: 'paystack', reference, status: 'succeeded', amountMinor, currency, paidAt: new Date('2026-02-01T10:00:00Z') }
    return { booking, paymentId, charge }
  }
  const totals = (paymentId: string) => getPayment(db, tenant.businessId, paymentId)

  it('does not count money until the charge is verified', async () => {
    const { paymentId, charge } = await open()
    expect(await totals(paymentId)).toMatchObject({ status: 'unpaid', paidMinor: 0, transactions: [{ status: 'pending' }] })
    expect(await settleProviderTransaction(ctx, { ...charge, status: 'failed' })).toBe('ignored')
    expect(await settleProviderTransaction(ctx, { ...charge, status: 'pending' })).toBe('ignored')
    expect(await totals(paymentId)).toMatchObject({ paidMinor: 0 })
    // The customer retried the declined card under the same reference.
    expect(await settleProviderTransaction(ctx, charge)).toBe('settled')
    expect(await totals(paymentId)).toMatchObject({
      status: 'partially_paid', paidMinor: 2_000_000, transactions: [{ status: 'succeeded', method: 'card', occurredAt: '2026-02-01T10:00:00.000Z' }]
    })
  })

  it('credits a charge once however often the webhook is delivered', async () => {
    const { paymentId, charge } = await open()
    const results = await Promise.all([1, 2, 3, 4].map(() => settleProviderTransaction(ctx, charge)))
    expect(results.sort()).toEqual(['already_settled', 'already_settled', 'already_settled', 'settled'])
    expect(await totals(paymentId)).toMatchObject({ paidMinor: 2_000_000 })
  })

  it('rejects a different amount, currency, provider or unknown reference', async () => {
    const { paymentId, charge } = await open()
    await expect(settleProviderTransaction(ctx, { ...charge, amountMinor: 20_000 })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(settleProviderTransaction(ctx, { ...charge, currency: 'GHS' })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(settleProviderTransaction(ctx, { ...charge, provider: 'flutterwave' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(settleProviderTransaction(ctx, { ...charge, reference: randomUUID() })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await totals(paymentId)).toMatchObject({ paidMinor: 0 })
  })

  it('records money that arrives after the booking was cancelled, so it can be refunded', async () => {
    const { booking, paymentId, charge } = await open()
    await db.update(s.bookings).set({ status: 'cancelled' }).where(eq(s.bookings.id, booking.id))
    expect(await settleProviderTransaction(ctx, charge)).toBe('settled')
    expect(await recordRefund(ctx, { ...as(tenant, paymentId), input: entry(2_000_000) })).toMatchObject({ status: 'refunded' })
  })

  it('refuses to start a charge for a cancelled booking, too much money or another tenant', async () => {
    const { booking, paymentId } = await insertBooking(db, tenant)
    const input = { businessId: tenant.businessId, paymentId, provider: 'paystack' as const, amountMinor: PRICE }
    await expect(openProviderTransaction(ctx, { ...input, amountMinor: PRICE + 1 })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    await expect(openProviderTransaction(ctx, { ...input, businessId: other.businessId })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await db.update(s.bookings).set({ status: 'cancelled' }).where(eq(s.bookings.id, booking.id))
    await expect(openProviderTransaction(ctx, input)).rejects.toMatchObject({ code: 'CONFLICT' })
  })
})
