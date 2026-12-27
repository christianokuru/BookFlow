import { and, eq, lt, notExists, sql } from 'drizzle-orm'
import type { VerificationPhoto } from '../../../shared/utils/constants'
import type { Executor, Tx } from '../../db/client'
import { verificationPhotos, verifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { seal, unseal } from '../../lib/crypto'
import { AppError, notFound } from '../../lib/errors'
import { assertImageSize } from '../media/service'
import { sniffImageType } from '../media/sniff'

/**
 * Identity documents never go through the public media library. They are encrypted, only the operator
 * can open them, and they are deleted with the decision.
 */
const contextOf = (businessId: string, kind: VerificationPhoto) => `verification:${businessId}:${kind}`

export async function storePhoto(tx: Tx, ctx: AppContext, photo: { businessId: string, kind: VerificationPhoto, bytes: Uint8Array | undefined }) {
  const { businessId, kind, bytes } = photo
  if (!bytes?.length) throw new AppError('VALIDATION_FAILED', 'Choose an image to upload.')
  assertImageSize(bytes.length)
  const contentType = sniffImageType(bytes)
  if (!contentType) throw new AppError('VALIDATION_FAILED', 'Upload a PNG, JPEG or WebP image.')
  const values = { contentType, data: seal(bytes, ctx.env.authSecret, contextOf(businessId, kind)), createdAt: new Date() }
  await tx.insert(verificationPhotos).values({ businessId, kind, ...values })
    .onConflictDoUpdate({ target: [verificationPhotos.businessId, verificationPhotos.kind], set: values })
}

export async function openPhoto(ctx: AppContext, businessId: string, kind: VerificationPhoto) {
  const [photo] = await ctx.db.select().from(verificationPhotos)
    .where(and(eq(verificationPhotos.businessId, businessId), eq(verificationPhotos.kind, kind)))
  if (!photo) throw notFound('Photo')
  return { contentType: photo.contentType, data: unseal(photo.data, ctx.env.authSecret, contextOf(businessId, kind)) }
}

export async function listPhotos(db: Executor, businessId: string): Promise<VerificationPhoto[]> {
  const rows = await db.select({ kind: verificationPhotos.kind }).from(verificationPhotos)
    .where(eq(verificationPhotos.businessId, businessId)).orderBy(verificationPhotos.kind)
  return rows.map(({ kind }) => kind)
}

export const deletePhotos = (tx: Tx, businessId: string) =>
  tx.delete(verificationPhotos).where(eq(verificationPhotos.businessId, businessId))

/** Photos uploaded to a form that was never sent. */
export async function purgeUnsentPhotos(db: Executor): Promise<number> {
  const { rowCount } = await db.delete(verificationPhotos).where(and(
    lt(verificationPhotos.createdAt, sql`now() - interval '1 day'`),
    notExists(db.select({ one: sql`1` }).from(verifications)
      .where(and(eq(verifications.businessId, verificationPhotos.businessId), eq(verifications.status, 'submitted'))))
  ))
  return rowCount ?? 0
}
