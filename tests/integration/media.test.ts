import { randomBytes } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { getBusiness, removeLogo, setLogo } from '../../server/modules/business/service'
import { deleteImageIfUnused, getImage, MAX_IMAGE_BYTES, storeImage } from '../../server/modules/media/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

const png = (size = 64) => new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), randomBytes(size - 8)]))
const store = (businessId: string, userId: string, bytes: Uint8Array | undefined) =>
  db.transaction(tx => storeImage(tx, { businessId, userId, bytes }))
const assets = (businessId: string) => db.select({ id: s.mediaAssets.id }).from(s.mediaAssets).where(eq(s.mediaAssets.businessId, businessId))

describe('storeImage', () => {
  it('stores and returns identical bytes with the detected type', async () => {
    const { businessId, owner } = await seedBusiness(db)
    const bytes = png(MAX_IMAGE_BYTES)
    const image = await getImage(db, await store(businessId, owner.id, bytes))
    expect(image.contentType).toBe('image/png')
    expect(Buffer.compare(Buffer.from(image.data), Buffer.from(bytes))).toBe(0)
  })

  it.each([
    ['too large', png(MAX_IMAGE_BYTES + 1), 'PAYLOAD_TOO_LARGE'],
    ['svg', new TextEncoder().encode('<svg onload="alert(1)"/>'), 'VALIDATION_FAILED'],
    ['empty', new Uint8Array(), 'VALIDATION_FAILED'],
    ['missing', undefined, 'VALIDATION_FAILED']
  ])('rejects %s input', async (_name, bytes, code) => {
    const { businessId, owner } = await seedBusiness(db)
    await expect(store(businessId, owner.id, bytes)).rejects.toMatchObject({ code })
    expect(await assets(businessId)).toEqual([])
  })

  it('caps images per business but reclaims abandoned uploads', async () => {
    const { businessId, owner, service } = await seedBusiness(db)
    const data = png()
    const rows = await db.insert(s.mediaAssets).values(Array.from({ length: 100 }, () => ({ businessId, contentType: 'image/png', size: data.length, data }))).returning()
    await expect(store(businessId, owner.id, data)).rejects.toMatchObject({ code: 'CONFLICT' })

    const used = rows[0]!.id
    await db.update(s.services).set({ imageAssetId: used }).where(eq(s.services.id, service.id))
    await db.update(s.mediaAssets).set({ createdAt: new Date(Date.now() - 2 * 86_400_000) }).where(eq(s.mediaAssets.businessId, businessId))
    const fresh = await store(businessId, owner.id, data)
    expect((await assets(businessId)).map(a => a.id).sort()).toEqual([used, fresh].sort())
  })
})

describe('logo', () => {
  it('is replaced and removed together with its image', async () => {
    const { businessId, owner } = await seedBusiness(db)
    const first = await setLogo(ctx, businessId, owner.id, png())
    const second = await setLogo(ctx, businessId, owner.id, png())
    expect(second.logoUrl).not.toBe(first.logoUrl)
    expect((await getBusiness(ctx, businessId)).logoUrl).toBe(second.logoUrl)
    expect((await assets(businessId)).map(a => `/media/${a.id}`)).toEqual([second.logoUrl])
    expect(await removeLogo(ctx, businessId)).toEqual({ logoUrl: null })
    expect(await assets(businessId)).toEqual([])
  })

  it('survives a rejected upload', async () => {
    const { businessId, owner } = await seedBusiness(db)
    const { logoUrl } = await setLogo(ctx, businessId, owner.id, png())
    await expect(setLogo(ctx, businessId, owner.id, new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' })
    expect((await getBusiness(ctx, businessId)).logoUrl).toBe(logoUrl)
  })
})

it('does not delete images of another business', async () => {
  const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
  const theirs = await store(b.businessId, b.owner.id, png())
  await deleteImageIfUnused(db, a.businessId, theirs)
  expect(await assets(b.businessId)).toHaveLength(1)
})
