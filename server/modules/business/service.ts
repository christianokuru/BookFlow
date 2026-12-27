import { and, asc, count, eq } from 'drizzle-orm'
import type { z } from 'zod'
import { slug as slugSchema, type createBusinessInput, type updateBusinessInput, type updateSettingsInput } from '../../../shared/schemas/business'
import type { BusinessDto, MeDto, SettingsDto } from '../../../shared/types/api'
import { bookings, businesses, businessHours, businessSettings, memberships, staffMembers, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound, toAppError } from '../../lib/errors'
import { createDefaultSubscription, getEffectivePlan } from '../billing/limits'
import { deleteImageIfUnused, mediaUrl, storeImage } from '../media/service'
import { lockBusiness } from './lock'
import { assertSlugUnclaimed, ownsSlug, retireSlug } from './slug'

export const MAX_OWNED_BUSINESSES = 5
const NINE_AM = 9 * 60
const FIVE_PM = 17 * 60
const MONDAY_TO_SATURDAY = [1, 2, 3, 4, 5, 6]

type BusinessRow = typeof businesses.$inferSelect

function toBusinessDto(row: BusinessRow): BusinessDto {
  const { id, name, slug, category, description, email, phone, address, city, timezone, currency } = row
  return {
    id, name, slug, category, description, email, phone, address, city, timezone, currency,
    logoUrl: mediaUrl(row.logoAssetId),
    createdAt: row.createdAt.toISOString()
  }
}

/** Turns constraint violations (such as a slug taken a moment ago) into errors the form can show. */
function rethrow(error: unknown): never {
  throw toAppError(error) ?? error
}

export async function getMe(ctx: AppContext, account: { id: string, name: string, email: string, image?: string | null }, isOperator = false): Promise<MeDto> {
  const rows = await ctx.db
    .select({ role: memberships.role, business: businesses })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(eq(memberships.userId, account.id))
    .orderBy(asc(memberships.createdAt))
  return {
    user: { id: account.id, name: account.name, email: account.email, image: account.image ?? null },
    isOperator,
    businesses: rows.map(({ role, business }) => ({
      businessId: business.id,
      name: business.name,
      slug: business.slug,
      role,
      logoUrl: mediaUrl(business.logoAssetId),
      timezone: business.timezone,
      currency: business.currency,
      suspendedReason: business.suspendedReason
    }))
  }
}

export async function checkSlug(ctx: AppContext, input: unknown): Promise<{ available: boolean, reason?: string }> {
  const parsed = slugSchema.safeParse(input)
  if (!parsed.success) return { available: false, reason: parsed.error.issues[0]?.message ?? 'Choose another link.' }
  const [taken] = await ctx.db.select({ id: businesses.id }).from(businesses).where(ownsSlug(parsed.data))
  return taken ? { available: false, reason: 'That booking link is already taken.' } : { available: true }
}

/** Creates a tenant that can take bookings as soon as it has a service. */
export async function createBusiness(
  ctx: AppContext, owner: { id: string, name: string }, input: z.output<typeof createBusinessInput>
): Promise<BusinessDto> {
  return ctx.db.transaction(async (tx) => {
    // Serialises creation per user so parallel requests cannot exceed the cap.
    await tx.select({ id: user.id }).from(user).where(eq(user.id, owner.id)).for('no key update')
    const [owned] = await tx.select({ total: count(), suspended: count(businesses.suspendedAt) }).from(memberships)
      .innerJoin(businesses, eq(businesses.id, memberships.businessId))
      .where(and(eq(memberships.userId, owner.id), eq(memberships.role, 'owner')))
    // Otherwise a suspended vendor would simply start again under another name.
    if (owned!.suspended) throw new AppError('FORBIDDEN', 'You cannot add a business while one of yours is suspended.')
    if (owned!.total >= MAX_OWNED_BUSINESSES) {
      throw new AppError('FORBIDDEN', `You can own up to ${MAX_OWNED_BUSINESSES} businesses.`)
    }

    await assertSlugUnclaimed(tx, input.slug)
    const [business] = await tx.insert(businesses).values(input).returning()
    const businessId = business!.id
    await tx.insert(businessSettings).values({ businessId })
    await tx.insert(businessHours).values(
      MONDAY_TO_SATURDAY.map(weekday => ({ businessId, weekday, opensAt: NINE_AM, closesAt: FIVE_PM }))
    )
    await tx.insert(memberships).values({ businessId, userId: owner.id, role: 'owner' })
    await tx.insert(staffMembers).values({ businessId, userId: owner.id, name: owner.name })
    await createDefaultSubscription(tx, businessId)
    return toBusinessDto(business!)
  }).catch(rethrow)
}

export async function getBusiness(ctx: AppContext, businessId: string): Promise<BusinessDto> {
  const [row] = await ctx.db.select().from(businesses).where(eq(businesses.id, businessId))
  if (!row) throw notFound('Business')
  return toBusinessDto(row)
}

export async function updateBusiness(
  ctx: AppContext, businessId: string, input: z.output<typeof updateBusinessInput>
): Promise<BusinessDto> {
  return ctx.db.transaction(async (tx) => {
    const current = await lockBusiness(tx, businessId)
    if (input.currency && input.currency !== current.currency) {
      // Bookings and payments keep the currency they were made in; reports cannot add up two currencies.
      const [booking] = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.businessId, businessId)).limit(1)
      if (booking) {
        throw new AppError('CONFLICT', 'The currency cannot change once you have bookings.', { currency: 'Locked because you have bookings' })
      }
    }
    if (input.slug && input.slug !== current.slug) {
      await assertSlugUnclaimed(tx, input.slug, businessId)
      await retireSlug(tx, businessId, { from: current.slug, to: input.slug })
    }
    const [updated] = await tx.update(businesses).set({ ...input, updatedAt: new Date() }).where(eq(businesses.id, businessId)).returning()
    return toBusinessDto(updated!)
  }).catch(rethrow)
}

/** Sets or, without bytes, removes the logo. The previous image is deleted. */
async function replaceLogo(ctx: AppContext, businessId: string, upload: { userId: string, bytes: Uint8Array | undefined } | null) {
  return ctx.db.transaction(async (tx) => {
    const { logoAssetId: previous } = await lockBusiness(tx, businessId)
    const logoAssetId = upload ? await storeImage(tx, { businessId, ...upload }) : null
    await tx.update(businesses).set({ logoAssetId }).where(eq(businesses.id, businessId))
    await deleteImageIfUnused(tx, businessId, previous)
    return { logoUrl: mediaUrl(logoAssetId) }
  })
}

export const setLogo = (ctx: AppContext, businessId: string, userId: string, bytes: Uint8Array | undefined) =>
  replaceLogo(ctx, businessId, { userId, bytes })
export const removeLogo = (ctx: AppContext, businessId: string) => replaceLogo(ctx, businessId, null)

function toSettingsDto(row: typeof businessSettings.$inferSelect): SettingsDto {
  const { businessId: _businessId, updatedAt: _updatedAt, ...settings } = row
  return settings
}

export async function getSettings(ctx: AppContext, businessId: string): Promise<SettingsDto> {
  const [row] = await ctx.db.select().from(businessSettings).where(eq(businessSettings.businessId, businessId))
  if (!row) throw notFound('Business')
  return toSettingsDto(row)
}

export async function updateSettings(
  ctx: AppContext, businessId: string, input: z.output<typeof updateSettingsInput>
): Promise<SettingsDto> {
  const current = await getSettings(ctx, businessId)
  // Forms submit every field, so only an actual change of colour needs the feature.
  if (input.brandColor && input.brandColor.toLowerCase() !== current.brandColor.toLowerCase()) {
    const plan = await getEffectivePlan(ctx.db, businessId)
    if (!plan.features.customBrandColor) {
      throw new AppError('PLAN_LIMIT_REACHED', 'Custom brand colours are not included in your plan.', { brandColor: 'Upgrade to change this' })
    }
  }
  const [updated] = await ctx.db.update(businessSettings).set({ ...input, updatedAt: new Date() })
    .where(eq(businessSettings.businessId, businessId)).returning()
  return toSettingsDto(updated!)
}
