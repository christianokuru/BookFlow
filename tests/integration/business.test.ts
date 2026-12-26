import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { createBusinessInput } from '../../shared/schemas/business'
import * as s from '../../server/db/schema'
import { getPublicBusiness } from '../../server/modules/business/public'
import {
  checkSlug, createBusiness, getBusiness, getMe, getSettings, MAX_OWNED_BUSINESSES, updateBusiness, updateSettings
} from '../../server/modules/business/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

const newUser = async (name = 'Bola') =>
  (await db.insert(s.user).values({ name, email: `${randomUUID()}@test.local`, emailVerified: true }).returning())[0]!
const input = (slug = `biz-${randomUUID().slice(0, 8)}`) =>
  createBusinessInput.parse({ name: 'Bola Cuts', category: 'barber', email: 'Bola@Test.local', slug })

describe('createBusiness', () => {
  it('creates a complete tenant', async () => {
    const owner = await newUser()
    const business = await createBusiness(ctx, owner, input())
    expect(business).toMatchObject({ name: 'Bola Cuts', email: 'bola@test.local', timezone: 'Africa/Lagos', currency: 'NGN', logoUrl: null })

    const where = { businessId: business.id }
    const hours = await db.select().from(s.businessHours).where(eq(s.businessHours.businessId, where.businessId)).orderBy(s.businessHours.weekday)
    expect(hours.map(h => [h.weekday, h.opensAt, h.closesAt])).toEqual([1, 2, 3, 4, 5, 6].map(d => [d, 540, 1020]))
    expect(await db.select().from(s.staffMembers).where(eq(s.staffMembers.businessId, business.id))).toMatchObject([{ name: 'Bola', userId: owner.id, isActive: true }])
    expect(await db.select().from(s.subscriptions).where(eq(s.subscriptions.businessId, business.id))).toMatchObject([{ planId: 'free' }])
    expect((await getSettings(ctx, business.id)).bookingEnabled).toBe(true)
    expect((await getMe(ctx, owner)).businesses).toMatchObject([{ businessId: business.id, role: 'owner', slug: business.slug }])
  })

  it('reports a taken slug on the field and leaves nothing behind', async () => {
    const [first, second] = [await newUser(), await newUser()]
    const taken = input()
    await createBusiness(ctx, first, taken)
    await expect(createBusiness(ctx, second, taken)).rejects.toMatchObject({ code: 'CONFLICT', fields: { slug: expect.any(String) } })
    expect((await getMe(ctx, second)).businesses).toEqual([])
  })

  it('caps owned businesses, even for parallel requests', async () => {
    const owner = await newUser()
    const results = await Promise.allSettled(Array.from({ length: MAX_OWNED_BUSINESSES + 3 }, () => createBusiness(ctx, owner, input())))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(MAX_OWNED_BUSINESSES)
    expect(results.filter(r => r.status === 'rejected').map(r => r.reason.code)).toEqual(['FORBIDDEN', 'FORBIDDEN', 'FORBIDDEN'])
  })
})

describe('checkSlug', () => {
  it('distinguishes free, taken, reserved and malformed links', async () => {
    const { business } = await seedBusiness(db)
    expect(await checkSlug(ctx, 'surely-free-link')).toEqual({ available: true })
    expect(await checkSlug(ctx, business.slug.toUpperCase())).toMatchObject({ available: false, reason: expect.stringContaining('taken') })
    expect(await checkSlug(ctx, 'dashboard')).toMatchObject({ available: false, reason: expect.stringContaining('reserved') })
    for (const bad of ['ab', 'has space', '-lead', 'a--b', undefined, ['a']]) {
      expect((await checkSlug(ctx, bad)).available).toBe(false)
    }
  })
})

describe('updateBusiness', () => {
  it('changes only the given fields', async () => {
    const { businessId, business } = await seedBusiness(db, { business: { description: 'Keep me' } })
    const slug = `new-${randomUUID().slice(0, 8)}`
    expect(await updateBusiness(ctx, businessId, { slug })).toMatchObject({ slug, name: business.name, description: 'Keep me' })
    expect(await updateBusiness(ctx, businessId, {})).toMatchObject({ slug })
  })

  it('keeps every earlier booking link working and reserved', async () => {
    const { businessId, business } = await seedBusiness(db)
    const [first, second] = [business.slug, `second-${randomUUID().slice(0, 8)}`]
    await updateBusiness(ctx, businessId, { slug: second })
    expect(await getPublicBusiness(ctx, first.toUpperCase())).toMatchObject({ slug: second })
    expect(await checkSlug(ctx, first)).toMatchObject({ available: false })
    const other = await seedBusiness(db)
    await expect(updateBusiness(ctx, other.businessId, { slug: first })).rejects.toMatchObject({ code: 'CONFLICT', fields: { slug: expect.any(String) } })
    await expect(createBusiness(ctx, other.owner, input(first))).rejects.toMatchObject({ code: 'CONFLICT' })
    // Its own old link can be taken back.
    await updateBusiness(ctx, businessId, { slug: first })
    expect(await getPublicBusiness(ctx, second)).toMatchObject({ slug: first })
  })

  it('limits how many links one business can reserve', async () => {
    const { businessId } = await seedBusiness(db)
    const rename = () => updateBusiness(ctx, businessId, { slug: `r-${randomUUID().slice(0, 8)}` })
    for (let i = 0; i < 5; i++) await rename()
    await expect(rename()).rejects.toMatchObject({ code: 'RATE_LIMITED' })
  })

  it('rejects a slug used by another business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    await expect(updateBusiness(ctx, a.businessId, { slug: b.business.slug })).rejects.toMatchObject({ code: 'CONFLICT', fields: { slug: expect.any(String) } })
    expect((await getBusiness(ctx, a.businessId)).slug).toBe(a.business.slug)
  })

  it('locks the currency once there are bookings', async () => {
    const { businessId, service, staff } = await seedBusiness(db)
    expect((await updateBusiness(ctx, businessId, { currency: 'GHS' })).currency).toBe('GHS')
    const [customer] = await db.insert(s.customers).values({ businessId, name: 'Chi', phone: '08030000000' }).returning()
    const startsAt = new Date('2030-01-07T09:00:00Z')
    const endsAt = new Date('2030-01-07T10:00:00Z')
    await db.insert(s.bookings).values({
      businessId, reference: `BF-${randomUUID()}`, serviceId: service.id, staffId: staff.id, customerId: customer!.id, status: 'confirmed',
      source: 'dashboard', startsAt, endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 60, bufferMinutes: 0,
      priceMinor: 100, depositMinor: 0, currency: 'GHS', customerName: 'Chi'
    })
    await expect(updateBusiness(ctx, businessId, { currency: 'NGN' })).rejects.toMatchObject({ code: 'CONFLICT', fields: { currency: expect.any(String) } })
    expect((await updateBusiness(ctx, businessId, { currency: 'GHS', city: 'Accra' })).city).toBe('Accra')
  })
})

describe('settings', () => {
  it('updates only the given business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    expect(await updateSettings(ctx, a.businessId, { autoConfirm: true, maxAdvanceDays: 90 })).toMatchObject({ autoConfirm: true, maxAdvanceDays: 90, slotIntervalMinutes: 30 })
    expect(await getSettings(ctx, b.businessId)).toMatchObject({ autoConfirm: false, maxAdvanceDays: 60 })
  })

  it('requires a plan with custom colours to change the brand colour', async () => {
    const free = await seedBusiness(db)
    const starter = await seedBusiness(db, { planId: 'starter' })
    await expect(updateSettings(ctx, free.businessId, { brandColor: '#112233' })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    // Resubmitting the current value with other settings is not a change.
    expect((await updateSettings(ctx, free.businessId, { brandColor: '#A855F7', minNoticeMinutes: 5 })).minNoticeMinutes).toBe(5)
    expect((await updateSettings(ctx, starter.businessId, { brandColor: '#112233' })).brandColor).toBe('#112233')
  })
})

describe('getPublicBusiness', () => {
  it('shows only what customers may see', async () => {
    const { businessId, business, service, staff } = await seedBusiness(db, { settings: { brandColor: '#112233' } })
    const other = await seedBusiness(db)
    const extra = { businessId, priceMinor: 100, durationMinutes: 30 }
    await db.insert(s.services).values([{ ...extra, name: 'Hidden', isActive: false }, { ...extra, name: 'Gone', deletedAt: new Date() }])
    await db.insert(s.staffMembers).values({ businessId, name: 'Away', isActive: false })

    const page = await getPublicBusiness(ctx, business.slug.toUpperCase())
    expect(page.services).toEqual([{
      id: service.id, name: 'Bridal makeup', description: null, priceMinor: 5_000_000, depositMinor: 2_000_000, durationMinutes: 60, imageUrl: null
    }])
    expect(page.staff).toEqual([{ id: staff.id, name: 'Ada', title: null }])
    expect(page.hours).toHaveLength(7)
    expect(page).toMatchObject({ showBranding: true, brandColor: '#a855f7' })
    const serialised = JSON.stringify(page)
    for (const secret of [businessId, business.logoAssetId, staff.userId, other.service.id]) {
      if (secret) expect(serialised).not.toContain(secret)
    }
  })

  it('applies paid branding features only while the paid period lasts', async () => {
    const { business, businessId } = await seedBusiness(db, { planId: 'professional', settings: { brandColor: '#112233' } })
    expect(await getPublicBusiness(ctx, business.slug)).toMatchObject({ showBranding: false, brandColor: '#112233' })
    await db.update(s.subscriptions).set({ currentPeriodEnd: new Date(Date.now() - 1000) }).where(eq(s.subscriptions.businessId, businessId))
    expect(await getPublicBusiness(ctx, business.slug)).toMatchObject({ showBranding: true, brandColor: '#a855f7' })
  })

  it('is a 404 for an unknown link', () =>
    expect(getPublicBusiness(ctx, 'nobody-here')).rejects.toMatchObject({ code: 'NOT_FOUND' }))
})
