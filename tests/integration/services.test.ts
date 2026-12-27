import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { serviceInput } from '../../shared/schemas/service'
import * as s from '../../server/db/schema'
import {
  createService, deleteService, listServices, reorderServices, updateService, uploadServiceImage
} from '../../server/modules/services/service'
import { createTestContext, seedBusiness } from '../helpers/context'

// Deposits are paused; their rules are kept for when they return.
vi.mock('../../shared/utils/features', () => ({ BOOKING_PAYMENTS: true }))

const { ctx, db, close } = createTestContext()
afterAll(close)

const PNG = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0])
const input = (over = {}) => serviceInput.parse({ name: 'Trim', priceMinor: 1000, durationMinutes: 30, ...over })
const assetIds = async (businessId: string) =>
  (await db.select({ id: s.mediaAssets.id }).from(s.mediaAssets).where(eq(s.mediaAssets.businessId, businessId))).map(a => a.id)

describe('plan limit', () => {
  it('holds under parallel creation and frees a place on delete', async () => {
    const { businessId, service } = await seedBusiness(db) // free plan: 3 services, 1 exists
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => createService(ctx, businessId, input())))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(2)
    expect(results.flatMap(r => r.status === 'rejected' ? [r.reason.code] : [])).toEqual(Array(3).fill('PLAN_LIMIT_REACHED'))
    await deleteService(ctx, businessId, service.id)
    await createService(ctx, businessId, input())
    expect(await listServices(ctx, businessId)).toHaveLength(3)
  })
})

describe('updateService', () => {
  it('checks the deposit against the merged price', async () => {
    const { businessId, service } = await seedBusiness(db) // price 5,000,000, deposit 2,000,000
    const badDeposit = { code: 'VALIDATION_FAILED', fields: { depositMinor: expect.any(String) } }
    await expect(updateService(ctx, businessId, service.id, { priceMinor: 1_000_000 })).rejects.toMatchObject(badDeposit)
    await expect(updateService(ctx, businessId, service.id, { depositMinor: 5_000_001 })).rejects.toMatchObject(badDeposit)
    expect(await updateService(ctx, businessId, service.id, { priceMinor: 100, depositMinor: 100 })).toMatchObject({ priceMinor: 100, depositMinor: 100 })
  })

  it('keeps the deposit valid when price and deposit change at the same time', async () => {
    const { businessId, service } = await seedBusiness(db)
    const results = await Promise.allSettled([
      updateService(ctx, businessId, service.id, { priceMinor: 3_000_000 }),
      updateService(ctx, businessId, service.id, { depositMinor: 4_000_000 })
    ])
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find(r => r.status === 'rejected')).toMatchObject({ reason: { code: 'VALIDATION_FAILED' } })
  })
})

describe('deleteService', () => {
  it('hides the service but keeps the row for past bookings', async () => {
    const { businessId, service } = await seedBusiness(db)
    await deleteService(ctx, businessId, service.id)
    expect(await listServices(ctx, businessId)).toEqual([])
    expect(await db.select().from(s.services).where(eq(s.services.id, service.id))).toHaveLength(1)
    await expect(deleteService(ctx, businessId, service.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(updateService(ctx, businessId, service.id, { name: 'Back' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('order', () => {
  it('applies the given order and leaves unlisted services at the end', async () => {
    const { businessId, service } = await seedBusiness(db)
    const second = await createService(ctx, businessId, input({ name: 'Second' }))
    const third = await createService(ctx, businessId, input({ name: 'Third' }))
    expect((await listServices(ctx, businessId)).map(x => x.id)).toEqual([service.id, second.id, third.id])
    await reorderServices(ctx, businessId, { ids: [third.id, service.id] })
    expect((await listServices(ctx, businessId)).map(x => x.id)).toEqual([third.id, service.id, second.id])
    await expect(reorderServices(ctx, businessId, { ids: [third.id, third.id] })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
  })
})

describe('images', () => {
  it('deletes replaced and removed images', async () => {
    const { businessId, owner, service } = await seedBusiness(db)
    const first = await uploadServiceImage(ctx, businessId, owner.id, PNG)
    const second = await uploadServiceImage(ctx, businessId, owner.id, PNG)
    expect((await updateService(ctx, businessId, service.id, { imageAssetId: first.id })).imageUrl).toBe(first.url)
    await updateService(ctx, businessId, service.id, { name: 'Renamed' })
    expect(await assetIds(businessId)).toHaveLength(2)
    await updateService(ctx, businessId, service.id, { imageAssetId: second.id })
    expect(await assetIds(businessId)).toEqual([second.id])
    await deleteService(ctx, businessId, service.id)
    expect(await assetIds(businessId)).toEqual([])
  })

  it('keeps an image that another service still shows', async () => {
    const { businessId, owner, service } = await seedBusiness(db)
    const image = await uploadServiceImage(ctx, businessId, owner.id, PNG)
    await updateService(ctx, businessId, service.id, { imageAssetId: image.id })
    const copy = await createService(ctx, businessId, input({ imageAssetId: image.id }))
    await updateService(ctx, businessId, service.id, { imageAssetId: null })
    expect((await listServices(ctx, businessId)).find(x => x.id === copy.id)?.imageAssetId).toBe(image.id)
  })
})

describe('tenant isolation', () => {
  it('treats services and images of another business as missing', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    const theirImage = await uploadServiceImage(ctx, b.businessId, b.owner.id, PNG)
    const missing = { code: 'NOT_FOUND' }
    await expect(updateService(ctx, a.businessId, b.service.id, { name: 'Hacked' })).rejects.toMatchObject(missing)
    await expect(deleteService(ctx, a.businessId, b.service.id)).rejects.toMatchObject(missing)
    await expect(reorderServices(ctx, a.businessId, { ids: [b.service.id] })).rejects.toMatchObject(missing)
    await expect(updateService(ctx, a.businessId, a.service.id, { imageAssetId: theirImage.id })).rejects.toMatchObject(missing)
    await expect(createService(ctx, a.businessId, input({ imageAssetId: theirImage.id }))).rejects.toMatchObject(missing)
    expect((await listServices(ctx, a.businessId)).map(x => x.id)).toEqual([a.service.id])
    expect(await listServices(ctx, b.businessId)).toMatchObject([{ id: b.service.id, name: 'Bridal makeup' }])
  })
})
