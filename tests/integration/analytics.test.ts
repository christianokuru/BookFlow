import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { getAnalytics } from '../../server/modules/analytics/service'
import { recordPayment, recordRefund } from '../../server/modules/payments/service'
import { openProviderTransaction } from '../../server/modules/payments/settlement'
import { createTestContext, seedBusiness } from '../helpers/context'
import { entry, insertBooking, type Tenant } from './payments-fixtures'

/** Wednesday 11 March 2026, 13:00 in Lagos (UTC+1). */
const NOW = new Date('2026-03-11T12:00:00Z')
const { ctx, db, close } = createTestContext()
afterAll(close)

const pay = (tenant: Tenant, paymentId: string, amount: number, occurredAt: string) =>
  recordPayment(ctx, { businessId: tenant.businessId, userId: tenant.owner.id, paymentId, input: entry(amount, { occurredAt }) })

describe('getAnalytics', () => {
  let tenant: Tenant
  let trimId: string
  beforeAll(async () => {
    tenant = await seedBusiness(db)
    const [trim] = await db.insert(s.services).values({ businessId: tenant.businessId, name: 'Trim', priceMinor: 1_000_000, durationMinutes: 30 }).returning()
    trimId = trim!.id
    const at = (startsAt: string, overrides: Partial<typeof s.bookings.$inferInsert> = {}) =>
      insertBooking(db, tenant, { startsAt: new Date(startsAt), createdAt: new Date(startsAt), ...overrides })

    // In the last seven days (5-11 March).
    const completed = await at('2026-03-09T09:00:00Z', { status: 'completed' })
    // 23:30 UTC on Monday 9 March is already Tuesday 10 March in Lagos.
    const late = await at('2026-03-09T23:30:00Z')
    await at('2026-03-06T09:00:00Z', { status: 'cancelled' })
    await at('2026-03-06T12:00:00Z', { status: 'no_show', serviceId: trimId, priceMinor: 1_000_000, depositMinor: 0 })
    await at('2026-03-11T15:00:00Z', { status: 'pending' })
    // After the range, but upcoming.
    await at('2026-04-20T09:00:00Z')
    // In the comparison period (26 February - 4 March).
    const previous = await at('2026-03-04T09:00:00Z', { status: 'completed' })
    // 23:30 UTC on 4 March is 5 March in Lagos: in the range, not in the comparison period.
    await at('2026-03-04T23:30:00Z', { serviceId: trimId, priceMinor: 1_000_000, depositMinor: 0 })

    await pay(tenant, completed.paymentId, 2_000_000, '2026-03-04T10:00:00Z')
    await pay(tenant, completed.paymentId, 3_000_000, '2026-03-09T23:30:00Z')
    await recordRefund(ctx, {
      businessId: tenant.businessId, userId: tenant.owner.id, paymentId: completed.paymentId, input: entry(500_000, { occurredAt: '2026-03-10T08:00:00Z' })
    })
    await pay(tenant, previous.paymentId, 1_500_000, '2026-03-03T10:00:00Z')
    // An unfinished gateway charge is not revenue.
    await openProviderTransaction(ctx, { businessId: tenant.businessId, paymentId: late.paymentId, provider: 'paystack', amountMinor: 5_000_000 })
  })

  it('summarises the range, compares it with the previous one and uses the business timezone', async () => {
    const result = await getAnalytics(db, tenant.businessId, { range: 'last_7_days' }, NOW)
    expect(result).toMatchObject({ from: '2026-03-05', to: '2026-03-11', timezone: 'Africa/Lagos', currency: 'NGN' })
    expect(result.totals).toEqual({
      bookings: 6, previousBookings: 1, upcoming: 2, completed: 1, cancelled: 1, noShows: 1, cancellationRate: 1 / 6,
      revenueMinor: 2_500_000, previousRevenueMinor: 3_500_000,
      // completed 500k (after the refund) + late 5M + no-show 1M + pending 5M + trim 1M; the cancelled booking owes nothing.
      outstandingMinor: 12_500_000, newCustomers: 6
    })
    expect(result.trend).toEqual([
      { date: '2026-03-05', bookings: 1, revenueMinor: 0 },
      { date: '2026-03-06', bookings: 2, revenueMinor: 0 },
      { date: '2026-03-07', bookings: 0, revenueMinor: 0 },
      { date: '2026-03-08', bookings: 0, revenueMinor: 0 },
      { date: '2026-03-09', bookings: 1, revenueMinor: 0 },
      // The payment at 23:30 UTC on the 9th belongs to the 10th in Lagos.
      { date: '2026-03-10', bookings: 1, revenueMinor: 2_500_000 },
      { date: '2026-03-11', bookings: 1, revenueMinor: 0 }
    ])
    expect(result.byWeekday.map(day => day.bookings)).toEqual([1, 1, 1, 1, 2, 0, 0])
    expect(result.popularServices).toEqual([
      { serviceId: tenant.service.id, name: 'Bridal makeup', bookings: 4, revenueMinor: 2_500_000 },
      { serviceId: trimId, name: 'Trim', bookings: 2, revenueMinor: 0 }
    ])
    expect(result.recentCustomers).toHaveLength(5)
    expect(result.recentCustomers[0]).toMatchObject({ name: 'Bisi Customer', createdAt: '2026-04-20T09:00:00.000Z' })
  })

  it('shows money for a service that was paid for but not booked in the range', async () => {
    const result = await getAnalytics(db, tenant.businessId, { range: 'custom', from: '2026-03-03', to: '2026-03-03' }, NOW)
    expect(result.totals).toMatchObject({ bookings: 0, cancellationRate: 0, revenueMinor: 1_500_000 })
    expect(result.popularServices).toEqual([{ serviceId: tenant.service.id, name: 'Bridal makeup', bookings: 0, revenueMinor: 1_500_000 }])
  })

  it('goes negative on a day with only refunds', async () => {
    const { paymentId } = await insertBooking(db, tenant, { startsAt: new Date('2026-01-10T09:00:00Z') })
    await pay(tenant, paymentId, 1_000, '2026-01-09T09:00:00Z')
    await recordRefund(ctx, { businessId: tenant.businessId, userId: tenant.owner.id, paymentId, input: entry(1_000, { occurredAt: '2026-01-10T09:00:00Z' }) })
    const result = await getAnalytics(db, tenant.businessId, { range: 'custom', from: '2026-01-10', to: '2026-01-10' }, NOW)
    expect(result.totals).toMatchObject({ revenueMinor: -1_000, previousRevenueMinor: 1_000 })
  })

  it('returns zeros for a new business and never includes another tenant', async () => {
    const empty = await seedBusiness(db)
    const result = await getAnalytics(db, empty.businessId, { range: 'last_30_days' }, NOW)
    expect(result.totals).toEqual({
      bookings: 0, previousBookings: 0, upcoming: 0, completed: 0, cancelled: 0, noShows: 0, cancellationRate: 0,
      revenueMinor: 0, previousRevenueMinor: 0, outstandingMinor: 0, newCustomers: 0
    })
    expect(result.trend).toHaveLength(30)
    expect(result.popularServices).toEqual([])
    expect(result.recentCustomers).toEqual([])
  })

  it('does not add up money in different currencies', async () => {
    const shop = await seedBusiness(db)
    const { paymentId } = await insertBooking(db, shop, { startsAt: new Date('2026-03-10T09:00:00Z') })
    await pay(shop, paymentId, 1_000_000, '2026-03-10T09:00:00Z')
    await db.update(s.businesses).set({ currency: 'GHS' }).where(eq(s.businesses.id, shop.businessId))
    const { totals, currency } = await getAnalytics(db, shop.businessId, { range: 'last_7_days' }, NOW)
    expect({ currency, ...totals }).toMatchObject({ currency: 'GHS', bookings: 1, revenueMinor: 0, outstandingMinor: 0 })
  })
})
