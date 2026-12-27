import { and, asc, eq, isNull } from 'drizzle-orm'
import type { PublicBusinessDto } from '../../../shared/types/api'
import { activeDeposit } from '../../../shared/utils/payments'
import { businesses, businessSettings, services, staffMembers } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { notFound } from '../../lib/errors'
import { getEffectivePlan } from '../billing/limits'
import { mediaUrl } from '../media/service'
import { ownsSlug } from './slug'
import { acceptsOnlinePayment } from '../payouts/service'
import { hasBadge } from '../verification/badge'
import { getSchedule } from '../schedule/service'

const DEFAULT_BRAND_COLOR = businessSettings.brandColor.default as string

/** Everything the booking page needs, field by field: whatever is not listed here stays private. */
export async function getPublicBusiness(ctx: AppContext, slug: string): Promise<PublicBusinessDto> {
  const { db } = ctx
  const [row] = await db
    .select({ business: businesses, settings: businessSettings })
    .from(businesses)
    .innerJoin(businessSettings, eq(businessSettings.businessId, businesses.id))
    .where(and(ownsSlug(slug), isNull(businesses.suspendedAt)))
  if (!row) throw notFound('Business')
  const { business, settings } = row

  const [hours, serviceRows, staff, plan, onlinePayment, verified] = await Promise.all([
    getSchedule(db, business.id),
    db.select().from(services)
      .where(and(eq(services.businessId, business.id), eq(services.isActive, true), isNull(services.deletedAt)))
      .orderBy(asc(services.sortOrder), asc(services.createdAt)),
    db.select({ id: staffMembers.id, name: staffMembers.name, title: staffMembers.title }).from(staffMembers)
      .where(and(eq(staffMembers.businessId, business.id), eq(staffMembers.isActive, true)))
      .orderBy(asc(staffMembers.sortOrder), asc(staffMembers.createdAt)),
    getEffectivePlan(db, business.id),
    acceptsOnlinePayment(ctx, business),
    hasBadge(db, business.id)
  ])

  return {
    name: business.name,
    slug: business.slug,
    category: business.category,
    description: business.description,
    email: business.email,
    phone: business.phone,
    address: business.address,
    city: business.city,
    timezone: business.timezone,
    currency: business.currency,
    logoUrl: mediaUrl(business.logoAssetId),
    // The chosen colour is kept after a downgrade, just not shown.
    brandColor: plan.features.customBrandColor ? settings.brandColor : DEFAULT_BRAND_COLOR,
    bookingEnabled: settings.bookingEnabled,
    cancellationPolicy: settings.cancellationPolicy,
    bookingInstructions: settings.bookingInstructions,
    minNoticeMinutes: settings.minNoticeMinutes,
    maxAdvanceDays: settings.maxAdvanceDays,
    onlinePayment,
    verified,
    showBranding: !plan.features.removeBranding,
    hours,
    services: serviceRows.map(service => ({
      id: service.id,
      name: service.name,
      description: service.description,
      priceMinor: service.priceMinor,
      depositMinor: activeDeposit(service.depositMinor),
      durationMinutes: service.durationMinutes,
      imageUrl: mediaUrl(service.imageAssetId)
    })),
    staff
  }
}
