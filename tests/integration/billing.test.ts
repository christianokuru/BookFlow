import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { assertWithinLimit, createDefaultSubscription, getEffectivePlan, type LimitKind } from '../../server/modules/billing/limits'
import { getSubscription, listPlans, requestPlanChange, withdrawPlanChange } from '../../server/modules/billing/service'
import { createTestContext, seedBusiness } from '../helpers/context'
import { insertBooking, type Tenant } from './payments-fixtures'

const DAY = 86_400_000
const { ctx, db, close } = createTestContext()
afterAll(close)

const setSubscription = (tenant: Tenant, values: Partial<typeof s.subscriptions.$inferInsert>) =>
  db.update(s.subscriptions).set(values).where(eq(s.subscriptions.businessId, tenant.businessId))
const inDays = (days: number) => new Date(Date.now() + days * DAY)

describe('plans', () => {
  it('lists the catalogue in order', async () => {
    const plans = await listPlans(db)
    expect(plans.map(plan => plan.id)).toEqual(['free', 'starter', 'professional', 'business'])
    expect(plans[0]).toEqual({
      id: 'free', name: 'Free', tagline: 'Get your booking page live', priceMinor: 0, currency: 'NGN',
      maxBookingsPerMonth: 30, maxServices: 3, maxStaff: 1, features: { removeBranding: false, customBrandColor: false, teamMembers: false },
      onlineFeeMinor: 20_000
    })
  })
  it('falls back to free when the paid period has passed or no subscription exists', async () => {
    const tenant = await seedBusiness(db, { planId: 'professional' })
    await setSubscription(tenant, { currentPeriodEnd: inDays(1) })
    expect((await getEffectivePlan(db, tenant.businessId)).id).toBe('professional')
    await setSubscription(tenant, { currentPeriodEnd: inDays(-1) })
    expect((await getEffectivePlan(db, tenant.businessId)).id).toBe('free')
    await db.delete(s.subscriptions).where(eq(s.subscriptions.businessId, tenant.businessId))
    expect((await getEffectivePlan(db, tenant.businessId)).id).toBe('free')
    await createDefaultSubscription(db, tenant.businessId)
    expect(await getSubscription(ctx, tenant.businessId)).toMatchObject({ plan: { id: 'free' }, status: 'active', currentPeriodEnd: null })
  })
})

describe('plan limits', () => {
  const addService = (tenant: Tenant) => db.transaction(async (tx) => {
    await assertWithinLimit(tx, tenant.businessId, 'services')
    await tx.insert(s.services).values({ businessId: tenant.businessId, name: 'Extra', priceMinor: 1000, durationMinutes: 30 })
  })

  it('lets exactly the remaining number through under concurrency', async () => {
    const tenant = await seedBusiness(db)
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => addService(tenant)))
    // Free allows three services and the seed already has one.
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(2)
    expect(results.filter(r => r.status === 'rejected').every(r => r.reason.code === 'PLAN_LIMIT_REACHED')).toBe(true)
    expect((await getSubscription(ctx, tenant.businessId)).usage.services).toBe(3)
  })

  it('frees a place when a service is deleted or a calendar deactivated', async () => {
    const tenant = await seedBusiness(db)
    await expect(assertWithinLimit(db, tenant.businessId, 'staff')).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    await db.update(s.staffMembers).set({ isActive: false }).where(eq(s.staffMembers.id, tenant.staff.id))
    await assertWithinLimit(db, tenant.businessId, 'staff')
    await addService(tenant)
    await addService(tenant)
    await expect(addService(tenant)).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    await db.update(s.services).set({ deletedAt: new Date() }).where(eq(s.services.id, tenant.service.id))
    await addService(tenant)
  })

  it('counts cancelled bookings but not those created before the local month began', async () => {
    const tenant = await seedBusiness(db, { business: { timezone: 'Pacific/Kiritimati' } })
    const { rows: [month] } = await db.execute<{ start: string }>(
      `SELECT date_trunc('month', now() AT TIME ZONE 'Pacific/Kiritimati') AT TIME ZONE 'Pacific/Kiritimati' AS start`)
    const monthStart = new Date(month!.start).getTime()
    await insertBooking(db, tenant, { createdAt: new Date(monthStart - 1000) })
    await insertBooking(db, tenant, { createdAt: new Date(monthStart) })
    await insertBooking(db, tenant, { status: 'cancelled' })
    expect((await getSubscription(ctx, tenant.businessId)).usage.bookingsThisMonth).toBe(2)
  })

  it('stops the 31st booking on free, not on an unlimited plan, and never counts another tenant', async () => {
    const [tenant, neighbour] = [await seedBusiness(db), await seedBusiness(db)]
    for (let i = 0; i < 30; i++) await insertBooking(db, tenant)
    await expect(assertWithinLimit(db, tenant.businessId, 'bookings')).rejects.toMatchObject({
      code: 'PLAN_LIMIT_REACHED', message: 'The Free plan includes 30 bookings a month. Upgrade to add more.'
    })
    await assertWithinLimit(db, neighbour.businessId, 'bookings')
    await setSubscription(tenant, { planId: 'business' })
    for (const kind of ['bookings', 'services', 'staff'] satisfies LimitKind[]) await assertWithinLimit(db, tenant.businessId, kind)
  })
})

describe('change requests', () => {
  it('stores an upgrade request without granting the plan, and can withdraw it', async () => {
    const tenant = await seedBusiness(db)
    const requested = await requestPlanChange(ctx, tenant.businessId, 'professional')
    expect(requested).toMatchObject({ plan: { id: 'free' }, requestedPlanId: 'professional', requestedAt: expect.any(String), invoices: [] })
    expect((await getEffectivePlan(db, tenant.businessId)).id).toBe('free')
    expect(await withdrawPlanChange(ctx, tenant.businessId)).toMatchObject({ requestedPlanId: null, requestedAt: null })
  })

  it('rejects the current plan', async () => {
    const tenant = await seedBusiness(db)
    await expect(requestPlanChange(ctx, tenant.businessId, 'free')).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('moves to free when the paid period ends, and not before', async () => {
    const tenant = await seedBusiness(db, { planId: 'starter' })
    await setSubscription(tenant, { currentPeriodEnd: inDays(5) })
    expect(await requestPlanChange(ctx, tenant.businessId, 'free')).toMatchObject({ plan: { id: 'starter' }, requestedPlanId: 'free' })
    await setSubscription(tenant, { currentPeriodEnd: inDays(-1) })
    expect(await getSubscription(ctx, tenant.businessId)).toMatchObject({ plan: { id: 'free' }, status: 'active', currentPeriodEnd: null, requestedPlanId: null })
    // A later upgrade request must not bring the old period back.
    expect(await requestPlanChange(ctx, tenant.businessId, 'starter')).toMatchObject({ plan: { id: 'free' }, status: 'active', requestedPlanId: 'starter' })
  })

  it('shows an unpaid renewal as past due and lets the owner ask for the same plan again', async () => {
    const tenant = await seedBusiness(db, { planId: 'starter' })
    await setSubscription(tenant, { currentPeriodEnd: inDays(-1) })
    expect(await getSubscription(ctx, tenant.businessId)).toMatchObject({ plan: { id: 'free' }, status: 'past_due', currentPeriodEnd: expect.any(String) })
    expect(await requestPlanChange(ctx, tenant.businessId, 'starter')).toMatchObject({ requestedPlanId: 'starter' })
  })
})

describe('operator CLI', () => {
  let tenant: Tenant
  beforeAll(async () => {
    tenant = await seedBusiness(db)
  })
  const run = (...args: string[]) => promisify(execFile)(process.execPath, ['--experimental-strip-types', 'scripts/set-plan.ts', ...args], {
    env: { ...process.env, DATABASE_URL: process.env.TEST_FILE_DATABASE_URL! }
  }).then(({ stdout }) => ({ ok: true, output: stdout }), (error: { stderr: string }) => ({ ok: false, output: error.stderr }))

  it('activates, extends, switches and ends a plan, with an invoice per payment', async () => {
    const { slug } = tenant.business
    await requestPlanChange(ctx, tenant.businessId, 'starter')

    expect(await run(slug, 'starter', '--months', '2', '--reference', 'TRF-100')).toMatchObject({ ok: true, output: expect.stringContaining('Starter') })
    const first = await getSubscription(ctx, tenant.businessId)
    expect(first).toMatchObject({
      plan: { id: 'starter' }, status: 'active', requestedPlanId: null,
      invoices: [{ planId: 'starter', amountMinor: 1_000_000, currency: 'NGN', status: 'paid', reference: 'TRF-100' }]
    })
    expect(first.invoices[0]!.periodEnd).toBe(first.currentPeriodEnd)

    // The same transfer cannot be applied twice.
    expect(await run(slug, 'starter', '--reference', 'TRF-100')).toMatchObject({ ok: false, output: expect.stringContaining('already applied') })
    expect((await getSubscription(ctx, tenant.businessId)).currentPeriodEnd).toBe(first.currentPeriodEnd)

    await run(slug, 'starter', '--reference', 'TRF-101')
    const extended = await getSubscription(ctx, tenant.businessId)
    expect(extended.currentPeriodStart).toBe(first.currentPeriodStart)
    expect(extended.invoices[0]).toMatchObject({ reference: 'TRF-101', amountMinor: 500_000, periodStart: first.currentPeriodEnd, periodEnd: extended.currentPeriodEnd })
    expect(Date.parse(extended.currentPeriodEnd!) - Date.parse(first.currentPeriodEnd!)).toBeGreaterThanOrEqual(28 * DAY)

    await run(slug, 'professional', '--reference', 'TRF-102')
    const switched = await getSubscription(ctx, tenant.businessId)
    expect(switched.plan.id).toBe('professional')
    expect(Date.parse(switched.currentPeriodStart)).toBeGreaterThan(Date.parse(first.currentPeriodStart))
    expect(Date.parse(switched.currentPeriodEnd!)).toBeLessThan(Date.now() + 32 * DAY)

    expect(await run(slug, 'free')).toMatchObject({ ok: true })
    const ended = await getSubscription(ctx, tenant.businessId)
    expect(ended).toMatchObject({ plan: { id: 'free' }, currentPeriodEnd: null })
    expect(ended.invoices).toHaveLength(3)
  })

  it.each([
    ['an unknown business', ['no-such-business', 'starter', '--reference', 'X'], 'No business found'],
    ['an unknown plan', ['any', 'platinum', '--reference', 'X'], 'Unknown plan'],
    ['a paid plan without a reference', ['any', 'starter'], '--reference is required'],
    ['a fraction of a month', ['any', 'starter', '--months', '1.5', '--reference', 'X'], '--months must be'],
    ['missing arguments', [], 'Usage:'],
    ['an unknown option', ['any', 'starter', '--month', '3'], 'Usage:']
  ])('refuses %s', async (_case, args, message) => {
    expect(await run(...args)).toMatchObject({ ok: false, output: expect.stringContaining(message) })
  })
})
