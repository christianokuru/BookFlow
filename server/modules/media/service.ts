import { and, count, eq, isNull, lt, notExists, sql } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { businesses, mediaAssets, services } from '../../db/schema'
import { AppError, notFound } from '../../lib/errors'
import { lockBusiness } from '../business/lock'
import { sniffImageType } from './sniff'

export const MAX_IMAGE_BYTES = 512 * 1024
const MAX_ASSETS_PER_BUSINESS = 100

export const mediaUrl = (id: string | null) => id ? `/media/${id}` : null

/** Used twice per upload: on the declared Content-Length, then on the bytes received. */
export function assertImageSize(bytes: number) {
  if (bytes > MAX_IMAGE_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'Images can be up to 512 KB.')
}

/** Not shown by the logo or a service of its own business (foreign keys rule out any other). */
const isUnused = (db: Executor) => and(
  notExists(db.select({ one: sql`1` }).from(businesses)
    .where(and(eq(businesses.id, mediaAssets.businessId), eq(businesses.logoAssetId, mediaAssets.id)))),
  notExists(db.select({ one: sql`1` }).from(services)
    .where(and(eq(services.businessId, mediaAssets.businessId), eq(services.imageAssetId, mediaAssets.id), isNull(services.deletedAt))))
)

/** Validates and stores an uploaded image. Must run in a transaction: the lock makes the cap reliable. */
export async function storeImage(tx: Executor, input: { businessId: string, userId: string, bytes: Uint8Array | undefined }): Promise<string> {
  const { businessId, userId, bytes } = input
  if (!bytes?.length) throw new AppError('VALIDATION_FAILED', 'Choose an image to upload.')
  assertImageSize(bytes.length)
  const contentType = sniffImageType(bytes)
  if (!contentType) throw new AppError('VALIDATION_FAILED', 'Upload a PNG, JPEG or WebP image.')

  await lockBusiness(tx, businessId)
  // Uploads abandoned before their form was saved would otherwise use up the allowance.
  await tx.delete(mediaAssets).where(and(
    eq(mediaAssets.businessId, businessId),
    lt(mediaAssets.createdAt, sql`now() - interval '1 day'`),
    isUnused(tx)
  ))
  const [usage] = await tx.select({ total: count() }).from(mediaAssets).where(eq(mediaAssets.businessId, businessId))
  if (usage!.total >= MAX_ASSETS_PER_BUSINESS) {
    throw new AppError('CONFLICT', `You can store up to ${MAX_ASSETS_PER_BUSINESS} images. Remove some before adding more.`)
  }
  const [asset] = await tx
    .insert(mediaAssets)
    .values({ businessId, contentType, size: bytes.length, data: bytes, createdBy: userId })
    .returning({ id: mediaAssets.id })
  return asset!.id
}

export async function assertOwnImage(tx: Executor, businessId: string, assetId: string) {
  const [asset] = await tx
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.businessId, businessId), eq(mediaAssets.id, assetId)))
  if (!asset) throw notFound('Image')
}

/** Removes a replaced image unless another record still shows it. */
export async function deleteImageIfUnused(tx: Executor, businessId: string, assetId: string | null) {
  if (!assetId) return
  await tx.delete(mediaAssets).where(and(eq(mediaAssets.businessId, businessId), eq(mediaAssets.id, assetId), isUnused(tx)))
}

export async function getImage(db: Executor, assetId: string) {
  const [asset] = await db
    .select({ contentType: mediaAssets.contentType, data: mediaAssets.data })
    .from(mediaAssets)
    .where(eq(mediaAssets.id, assetId))
  if (!asset) throw notFound('Image')
  return asset
}
