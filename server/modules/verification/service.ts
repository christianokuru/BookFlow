import { eq } from 'drizzle-orm'
import type { z } from 'zod'
import type { verificationInput } from '../../../shared/schemas/verification'
import type { VerificationDto } from '../../../shared/types/api'
import { VERIFICATION_FEE, VERIFICATION_PHOTOS, type VerificationPhoto } from '../../../shared/utils/constants'
import type { Tx } from '../../db/client'
import { verifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError } from '../../lib/errors'
import { lockBusiness } from '../business/lock'
import { sendReviewRequestEmail } from '../notifications/auth-email'
import { findGateway } from '../payments/providers'
import { hasBadge } from './badge'
import { listPhotos, storePhoto } from './photos'

type Verification = typeof verifications.$inferSelect

/** The owner's side: pay once, send details, wait. The decision is made in review.ts. */
const isAvailable = (ctx: AppContext) => !!findGateway(ctx.env) && ctx.env.operatorEmails.length > 0

/** An approved business sends its details again when it has lost the badge, for example after a new name. */
const mayEdit = (row: Verification | undefined, badge: boolean) =>
  row?.status === 'details_needed' || (row?.status === 'approved' && !badge)

export async function getVerification(ctx: AppContext, businessId: string): Promise<VerificationDto> {
  const [[row], badge, photos] = await Promise.all([
    ctx.db.select().from(verifications).where(eq(verifications.businessId, businessId)),
    hasBadge(ctx.db, businessId),
    listPhotos(ctx.db, businessId)
  ])
  return {
    available: isAvailable(ctx),
    feeMinor: VERIFICATION_FEE.amountMinor,
    currency: VERIFICATION_FEE.currency,
    status: row?.status ?? 'none',
    hasBadge: badge,
    canSubmit: mayEdit(row, badge),
    note: row?.note ?? null,
    legalName: row?.legalName ?? null,
    idType: row?.idType ?? null,
    registrationNumber: row?.registrationNumber ?? null,
    profileUrl: row?.profileUrl ?? null,
    photos,
    decidedAt: row?.decidedAt?.toISOString() ?? null
  }
}

export async function assertCanBuyVerification(tx: Tx, ctx: AppContext, businessId: string): Promise<void> {
  if (!isAvailable(ctx)) throw new AppError('CONFLICT', 'Verification is not available yet.')
  await lockBusiness(tx, businessId)
  const [existing] = await tx.select({ id: verifications.businessId }).from(verifications).where(eq(verifications.businessId, businessId))
  if (existing) throw new AppError('CONFLICT', 'You have already paid for verification.')
}

/** Called once the fee has arrived. */
export async function openVerification(tx: Tx, { businessId, reference }: { businessId: string, reference: string }): Promise<void> {
  const { rowCount } = await tx.insert(verifications).values({ businessId }).onConflictDoNothing()
  if (!rowCount) console.error('[verification] paid twice, refund', reference)
}

async function lockEditable(tx: Tx, businessId: string) {
  const business = await lockBusiness(tx, businessId)
  const [row] = await tx.select().from(verifications).where(eq(verifications.businessId, businessId)).for('update')
  if (!mayEdit(row, await hasBadge(tx, businessId))) throw new AppError('CONFLICT', 'You cannot send details right now.')
  return business
}

export async function uploadPhoto(ctx: AppContext, photo: { businessId: string, kind: VerificationPhoto, bytes: Uint8Array | undefined }): Promise<VerificationDto> {
  await ctx.db.transaction(async (tx) => {
    await lockEditable(tx, photo.businessId)
    await storePhoto(tx, ctx, photo)
  })
  return getVerification(ctx, photo.businessId)
}

export async function submitVerification(
  ctx: AppContext, member: { businessId: string, userId: string }, input: z.output<typeof verificationInput>
): Promise<VerificationDto> {
  const { businessId, userId } = member
  const businessName = await ctx.db.transaction(async (tx) => {
    const { name } = await lockEditable(tx, businessId)
    const photos = await listPhotos(tx, businessId)
    if (VERIFICATION_PHOTOS.some(kind => !photos.includes(kind))) throw new AppError('VALIDATION_FAILED', 'Add both photos first.')
    await tx.update(verifications).set({
      ...input, status: 'submitted', businessName: name, submittedBy: userId, submittedAt: new Date(), note: null, decidedBy: null, decidedAt: null
    }).where(eq(verifications.businessId, businessId))
    return name
  })
  ctx.defer(() => Promise.all(ctx.env.operatorEmails.map(to => sendReviewRequestEmail(ctx, { to, businessName }))))
  return getVerification(ctx, businessId)
}
