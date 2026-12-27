import { and, eq } from 'drizzle-orm'
import type { AvailabilityDto, CheckoutDto, PublicBookingDto } from '../../../shared/types/api'
import { bookings, businesses, businessSettings, staffMembers } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { verifyBookingToken } from '../../lib/crypto'
import { notFound } from '../../lib/errors'
import { getAvailability, type DateRange } from '../availability/service'
import { getEffectivePlan } from '../billing/limits'
import { assertNotSuspended } from '../business/suspension'
import { mediaUrl } from '../media/service'
import { startBookingCheckout } from '../checkout/start'
import { acceptsOnlinePayment } from '../payouts/service'
import { getPaymentSummary } from '../payments/service'
import { hasBadge } from '../verification/badge'
import { changeStatus, rescheduleBooking } from './change'
import { assertCustomerMay, customerMay } from './policy'

const DEFAULT_BRAND_COLOR = businessSettings.brandColor.default as string

/** The signed link is the customer's only credential. A forged one looks like a missing booking. */
async function findByToken(ctx: AppContext, token: string) {
  const bookingId = verifyBookingToken(token, ctx.env.bookingLinkSecret)
  if (!bookingId) throw notFound('Booking')
  const [row] = await ctx.db
    .select({ booking: bookings, business: businesses, settings: businessSettings, staff: { name: staffMembers.name, isActive: staffMembers.isActive } })
    .from(bookings)
    .innerJoin(businesses, eq(businesses.id, bookings.businessId))
    .innerJoin(businessSettings, eq(businessSettings.businessId, bookings.businessId))
    .innerJoin(staffMembers, and(eq(staffMembers.id, bookings.staffId), eq(staffMembers.businessId, bookings.businessId)))
    .where(eq(bookings.id, bookingId))
  if (!row) throw notFound('Booking')
  return row
}

export async function getPublicBooking(ctx: AppContext, token: string, now = new Date()): Promise<PublicBookingDto> {
  const { booking, business, settings, staff } = await findByToken(ctx, token)
  const [payment, plan, onlinePayment, verified] = await Promise.all([
    getPaymentSummary(ctx.db, business.id, booking.id),
    getEffectivePlan(ctx.db, business.id),
    acceptsOnlinePayment(ctx, business),
    hasBadge(ctx.db, business.id)
  ])
  return {
    reference: booking.reference,
    status: booking.status,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    serviceId: booking.serviceId,
    serviceName: booking.serviceName,
    durationMinutes: booking.durationMinutes,
    staffName: staff.name,
    priceMinor: booking.priceMinor,
    depositMinor: booking.depositMinor,
    currency: booking.currency,
    // Net of refunds: what the business currently holds for this booking.
    paidMinor: payment ? payment.paidMinor - payment.refundedMinor : 0,
    outstandingMinor: payment ? payment.outstandingMinor : booking.priceMinor,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    customerPhone: booking.customerPhone,
    customerNote: booking.customerNote,
    canCancel: customerMay('cancel', booking, settings, now),
    canReschedule: !business.suspendedAt && customerMay('reschedule', booking, settings, now),
    canPayOnline: onlinePayment && !business.suspendedAt && !!booking.customerEmail && booking.status !== 'no_show' && !!payment?.outstandingMinor,
    changeWindowHours: settings.changeWindowHours,
    business: {
      name: business.name,
      slug: business.slug,
      phone: business.phone,
      email: business.email,
      address: business.address,
      city: business.city,
      timezone: business.timezone,
      logoUrl: mediaUrl(business.logoAssetId),
      // Same rule as the booking page: custom colours are a plan feature.
      brandColor: plan.features.customBrandColor ? settings.brandColor : DEFAULT_BRAND_COLOR,
      showBranding: !plan.features.removeBranding,
      verified,
      suspended: !!business.suspendedAt,
      bookingInstructions: settings.bookingInstructions,
      cancellationPolicy: settings.cancellationPolicy
    }
  }
}

/** Times this booking could move to, using the terms it was made on. */
export async function getRescheduleAvailability(ctx: AppContext, token: string, range: DateRange, now = new Date()): Promise<AvailabilityDto> {
  const { booking, business, settings, staff } = await findByToken(ctx, token)
  assertNotSuspended(business)
  assertCustomerMay('reschedule', booking, settings, now)
  return getAvailability(ctx, {
    ...range,
    business,
    settings,
    minNoticeMinutes: settings.minNoticeMinutes,
    durationMinutes: booking.durationMinutes,
    bufferMinutes: booking.bufferMinutes,
    // Same rule as `rescheduleBooking`: stay with the same person while they take bookings.
    staffId: staff.isActive ? booking.staffId : null,
    excludeBookingId: booking.id,
    now
  })
}

export async function cancelPublicBooking(ctx: AppContext, token: string, reason: string | null, now = new Date()): Promise<PublicBookingDto> {
  const { booking } = await findByToken(ctx, token)
  await changeStatus(ctx, {
    businessId: booking.businessId, bookingId: booking.id, actor: { type: 'customer' }, status: 'cancelled', reason, now
  })
  return getPublicBooking(ctx, token, now)
}

export async function reschedulePublicBooking(ctx: AppContext, token: string, startsAt: Date, now = new Date()): Promise<PublicBookingDto> {
  const { booking, business } = await findByToken(ctx, token)
  assertNotSuspended(business)
  await rescheduleBooking(ctx, {
    businessId: booking.businessId, bookingId: booking.id, actor: { type: 'customer' }, startsAt, staffId: null, now
  })
  return getPublicBooking(ctx, token, now)
}

export async function payPublicBooking(ctx: AppContext, token: string, pay: 'deposit' | 'balance'): Promise<CheckoutDto> {
  const { booking, business } = await findByToken(ctx, token)
  const payment = await getPaymentSummary(ctx.db, business.id, booking.id)
  if (!payment) throw notFound('Payment')
  return startBookingCheckout(ctx, {
    businessId: business.id, currency: business.currency, paymentId: payment.id, customerEmail: booking.customerEmail, pay
  })
}
