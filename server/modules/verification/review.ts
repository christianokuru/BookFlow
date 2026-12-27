import { asc, desc, eq, inArray } from 'drizzle-orm'
import type { z } from 'zod'
import type { verificationDecisionInput } from '../../../shared/schemas/verification'
import type { VerificationReviewDto } from '../../../shared/types/api'
import type { VerificationStatus } from '../../../shared/utils/constants'
import { businesses, user, verificationPhotos, verifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { logAction } from '../admin/log'
import { listOwnerEmails } from '../business/owners'
import { sendVerificationEmail } from '../notifications/auth-email'
import { deletePhotos } from './photos'

type Decision = z.output<typeof verificationDecisionInput>
/** What each decision leads to, and from where. An approval can be taken back and a refusal reopened. */
const DECISIONS: Record<Decision['decision'], { from: VerificationStatus[], to: VerificationStatus }> = {
  approve: { from: ['submitted'], to: 'approved' },
  return: { from: ['submitted', 'refused'], to: 'details_needed' },
  refuse: { from: ['submitted', 'approved'], to: 'refused' }
}
const LOGGED = { approve: 'verification_approved', return: 'verification_returned', refuse: 'verification_refused' } as const
const PAGE = 100

/** Everything waiting, oldest first, then the latest decisions. */
export async function listReviews({ db }: AppContext): Promise<VerificationReviewDto[]> {
  const select = () => db.select({ row: verifications, business: businesses, person: { name: user.name, email: user.email } }).from(verifications)
    .innerJoin(businesses, eq(businesses.id, verifications.businessId)).leftJoin(user, eq(user.id, verifications.submittedBy))
  const [waiting, decided, photos] = await Promise.all([
    select().where(eq(verifications.status, 'submitted')).orderBy(asc(verifications.submittedAt)).limit(PAGE),
    select().where(inArray(verifications.status, ['approved', 'refused'])).orderBy(desc(verifications.decidedAt)).limit(PAGE),
    db.select({ businessId: verificationPhotos.businessId, kind: verificationPhotos.kind }).from(verificationPhotos)
      .innerJoin(verifications, eq(verifications.businessId, verificationPhotos.businessId)).where(eq(verifications.status, 'submitted'))
  ])
  return [...waiting, ...decided].map(({ row, business, person }) => ({
    businessId: business.id,
    businessName: row.businessName!,
    currentName: business.name,
    slug: business.slug,
    category: business.category,
    city: business.city,
    phone: business.phone,
    email: business.email,
    businessCreatedAt: business.createdAt.toISOString(),
    submittedBy: person,
    status: row.status,
    legalName: row.legalName,
    idType: row.idType,
    registrationNumber: row.registrationNumber,
    profileUrl: row.profileUrl,
    note: row.note,
    photos: photos.filter(photo => photo.businessId === business.id).map(({ kind }) => kind),
    submittedAt: row.submittedAt!.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null
  }))
}

export async function decide(ctx: AppContext, target: { businessId: string, operatorId: string }, input: Decision): Promise<VerificationReviewDto[]> {
  const { businessId, operatorId } = target
  const { decision, note } = input
  const businessName = await ctx.db.transaction(async (tx) => {
    const [row] = await tx.select().from(verifications).where(eq(verifications.businessId, businessId)).for('update')
    if (!row) throw notFound('Verification')
    const { from, to } = DECISIONS[decision]
    // The time stands for what was on the operator's screen: details sent since then have not been looked at.
    if (!from.includes(row.status) || row.submittedAt?.toISOString() !== input.submittedAt) {
      throw new AppError('CONFLICT', 'This request has changed. Reload the page and look again.')
    }
    await tx.update(verifications).set({ status: to, note, decidedBy: operatorId, decidedAt: new Date() }).where(eq(verifications.businessId, businessId))
    await deletePhotos(tx, businessId)
    await logAction(tx, { businessId, operatorId, action: LOGGED[decision], note })
    return row.businessName!
  })
  ctx.defer(async () => {
    await Promise.all((await listOwnerEmails(ctx.db, businessId)).map(to =>
      sendVerificationEmail(ctx, { businessId, businessName, to, decision, note })))
  })
  return listReviews(ctx)
}
