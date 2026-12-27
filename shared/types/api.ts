import type {
  BookingStatus, BusinessCategory, EmailStatus, EmailTemplate, IdType, PaymentMethod, PaymentProviderName, PaymentStatus,
  OperatorAction, PlanId, Role, SubscriptionStatus, VendorSegment, VerificationPhoto, VerificationStatus
} from '../utils/constants'

/** Response shapes. Dates are ISO-8601 strings in UTC; money is integer minor units. */
export interface Page<T> { items: T[], total: number, page: number, pageSize: number }
export interface ApiErrorData { code: string, message: string, fields?: Record<string, string> }

export interface MembershipDto { businessId: string, name: string, slug: string, role: Role, logoUrl: string | null, timezone: string, currency: string
  /** Set while BookFlow has taken the business offline. */
  suspendedReason: string | null
}
export interface MeDto {
  user: { id: string, name: string, email: string, image: string | null }
  businesses: MembershipDto[]
  /** Runs BookFlow itself and may use the admin area. */
  isOperator: boolean
}

export interface BusinessDto {
  id: string, name: string, slug: string, category: BusinessCategory, description: string | null
  email: string, phone: string | null, address: string | null, city: string | null
  timezone: string, currency: string, logoUrl: string | null, createdAt: string
}
export interface SettingsDto {
  bookingEnabled: boolean, autoConfirm: boolean, slotIntervalMinutes: number, minNoticeMinutes: number, maxAdvanceDays: number
  allowCustomerCancel: boolean, allowCustomerReschedule: boolean, changeWindowHours: number, reminderHoursBefore: number
  cancellationPolicy: string | null, bookingInstructions: string | null, brandColor: string
}
export interface DayScheduleDto { weekday: number, opensAt: number, closesAt: number, breaks: { startsAt: number, endsAt: number }[] }
export interface ExceptionDto { id: string, date: string, kind: 'closed' | 'custom_hours', opensAt: number | null, closesAt: number | null, reason: string | null }
export interface BlockedPeriodDto { id: string, staffId: string | null, staffName: string | null, startsAt: string, endsAt: string, reason: string | null }

export interface StaffDto { id: string, name: string, title: string | null, isActive: boolean, userId: string | null }
export interface MemberDto { id: string, userId: string, name: string, email: string, role: Role, joinedAt: string }
export interface InvitationDto { id: string, email: string, role: Role, expiresAt: string, createdAt: string }

export interface ServiceDto {
  id: string, name: string, description: string | null, priceMinor: number, depositMinor: number
  durationMinutes: number, bufferMinutes: number, imageAssetId: string | null, imageUrl: string | null, isActive: boolean
}

export interface SlotDto { startsAt: string, endsAt: string }
export interface DayAvailabilityDto { date: string, slots: SlotDto[] }
export interface AvailabilityDto { timezone: string, days: DayAvailabilityDto[] }

export interface PublicBusinessDto {
  name: string, slug: string, category: BusinessCategory, description: string | null, email: string, phone: string | null
  address: string | null, city: string | null, timezone: string, currency: string, logoUrl: string | null
  brandColor: string, bookingEnabled: boolean, cancellationPolicy: string | null, bookingInstructions: string | null
  minNoticeMinutes: number, maxAdvanceDays: number, showBranding: boolean
  /** BookFlow has checked who runs it. */
  verified: boolean
  /** Whether deposits can be paid by card or transfer while booking. */
  onlinePayment: boolean
  hours: DayScheduleDto[]
  services: Omit<ServiceDto, 'isActive' | 'imageAssetId' | 'bufferMinutes'>[]
  staff: { id: string, name: string, title: string | null }[]
}

export interface PaymentSummaryDto {
  id: string, status: PaymentStatus, currency: string, amountMinor: number, depositMinor: number
  paidMinor: number, refundedMinor: number, outstandingMinor: number
}
export interface BookingListItemDto {
  id: string, reference: string, status: BookingStatus, source: 'public' | 'dashboard'
  startsAt: string, endsAt: string, serviceId: string, serviceName: string, durationMinutes: number
  staff: { id: string, name: string }
  customer: { id: string, name: string, email: string | null, phone: string | null }
  priceMinor: number, currency: string
  /** Null for roles without payments:read. */
  paymentStatus: PaymentStatus | null, createdAt: string
}
export interface BookingHistoryDto {
  id: string, event: 'created' | 'status_changed' | 'rescheduled', fromStatus: BookingStatus | null, toStatus: BookingStatus
  previousStartsAt: string | null, newStartsAt: string | null, actor: 'customer' | 'member' | 'system', actorName: string | null
  note: string | null, createdAt: string
}
export interface BookingDetailDto extends BookingListItemDto {
  bufferMinutes: number, depositMinor: number, customerNote: string | null, cancellationReason: string | null, cancelledAt: string | null
  allowedTransitions: BookingStatus[], canReschedule: boolean
  /** Null for roles without payments:read. */
  payment: PaymentSummaryDto | null
  history: BookingHistoryDto[]
}

/** What a customer sees through their signed link. */
export interface PublicBookingDto {
  reference: string, status: BookingStatus, startsAt: string, endsAt: string
  serviceId: string, serviceName: string, durationMinutes: number, staffName: string
  priceMinor: number, depositMinor: number, currency: string, paidMinor: number, outstandingMinor: number
  customerName: string, customerEmail: string | null, customerPhone: string | null, customerNote: string | null
  canCancel: boolean, canReschedule: boolean, changeWindowHours: number
  /** Something is owed and it can be paid online. */
  canPayOnline: boolean
  business: { name: string, slug: string, phone: string | null, email: string, address: string | null, city: string | null, timezone: string, logoUrl: string | null, brandColor: string, showBranding: boolean, verified: boolean, suspended: boolean, bookingInstructions: string | null, cancellationPolicy: string | null }
}
export interface CreatedBookingDto { token: string, booking: PublicBookingDto }

export interface CustomerListItemDto {
  id: string, name: string, email: string | null, phone: string | null
  totalBookings: number, completedBookings: number, noShows: number, lastBookingAt: string | null, createdAt: string
}
export interface CustomerNoteDto { id: string, body: string, authorName: string | null, createdAt: string, canDelete: boolean }
export interface CustomerDetailDto extends CustomerListItemDto {
  cancelledBookings: number, nextBookingAt: string | null
  /** Null for roles without payments:read. */
  totalPaidMinor: number | null
  notes: CustomerNoteDto[]
}

export interface PaymentTransactionDto {
  id: string, kind: 'payment' | 'refund', status: 'pending' | 'succeeded' | 'failed', method: PaymentMethod, provider: PaymentProviderName
  amountMinor: number, reference: string | null, note: string | null, recordedByName: string | null, occurredAt: string
}
export interface PaymentDetailDto extends PaymentSummaryDto { bookingId: string, transactions: PaymentTransactionDto[] }
export interface PaymentListItemDto extends PaymentSummaryDto {
  bookingId: string, reference: string, bookingStatus: BookingStatus, customerName: string, serviceName: string, startsAt: string
}

export interface PlanDto {
  id: PlanId, name: string, tagline: string, priceMinor: number, currency: string
  maxBookingsPerMonth: number | null, maxServices: number | null, maxStaff: number | null
  features: { removeBranding: boolean, customBrandColor: boolean, teamMembers: boolean }
  /** BookFlow's fee on each online customer payment, before the percentage cap. */
  onlineFeeMinor: number
}
export interface CheckoutDto { url: string }
export interface BankDto { code: string, name: string }
export interface PayoutAccountDto {
  /** Why online payments cannot be switched on, or null when they can. */
  unavailable: 'not_configured' | 'currency' | null
  onlineFeeMinor: number
  account: { bankName: string, accountName: string, accountLast4: string, connectedAt: string } | null
}
export interface SubscriptionDto {
  plan: PlanDto, status: SubscriptionStatus, currentPeriodStart: string, currentPeriodEnd: string | null
  requestedPlanId: PlanId | null, requestedAt: string | null
  /** False while no payment gateway is configured: paid plans are then requested and paid by transfer. */
  onlineCheckout: boolean
  usage: { bookingsThisMonth: number, services: number, staff: number }
  invoices: { id: string, planId: PlanId, amountMinor: number, currency: string, status: 'paid' | 'void', reference: string | null, periodStart: string, periodEnd: string, createdAt: string }[]
}

export interface AnalyticsDto {
  from: string, to: string, timezone: string, currency: string
  /** Bookings whose appointment falls in the range. `previous*` covers the equally long period before it. */
  totals: {
    bookings: number, previousBookings: number, upcoming: number, completed: number, cancelled: number, noShows: number
    /** cancelled / bookings, 0..1 */
    cancellationRate: number
    /** Succeeded payments minus refunds, by date received. */
    revenueMinor: number, previousRevenueMinor: number, outstandingMinor: number, newCustomers: number
  }
  trend: { date: string, bookings: number, revenueMinor: number }[]
  byWeekday: { weekday: number, bookings: number }[]
  popularServices: { serviceId: string, name: string, bookings: number, revenueMinor: number }[]
  recentCustomers: { id: string, name: string, email: string | null, createdAt: string }[]
}

export interface NotificationDto {
  id: string, template: EmailTemplate, recipient: string, status: EmailStatus, attempts: number, lastError: string | null
  bookingId: string | null, createdAt: string, sentAt: string | null
}

export interface SignInOptionsDto { google: boolean }

export interface VerificationDetails { legalName: string | null, idType: IdType | null, registrationNumber: string | null, profileUrl: string | null }
/** What the owner sees. */
export interface VerificationDto extends VerificationDetails {
  /** False until BookFlow can take the fee and someone is there to review. */
  available: boolean
  feeMinor: number, currency: string
  status: VerificationStatus | 'none'
  /** Whether customers see the badge. An approved business loses it by changing its name. */
  hasBadge: boolean
  /** Whether details can be sent now. */
  canSubmit: boolean
  note: string | null, photos: VerificationPhoto[], decidedAt: string | null
}
/** What the operator sees. */
export interface VerificationReviewDto extends VerificationDetails {
  businessId: string, businessName: string, currentName: string, slug: string, category: BusinessCategory, city: string | null
  phone: string | null, email: string, businessCreatedAt: string, submittedBy: { name: string, email: string } | null
  status: VerificationStatus, note: string | null, photos: VerificationPhoto[], submittedAt: string, decidedAt: string | null
}

/** A business as the people who run BookFlow see it. Totals only: nothing about its customers. */
export interface VendorListItemDto {
  id: string, name: string, slug: string, logoUrl: string | null, category: BusinessCategory, city: string | null
  phone: string | null, email: string, timezone: string, owner: { name: string, email: string } | null
  planId: PlanId, planName: string
  /** End of the last period that was paid for. In the past when it was not renewed. */
  paidUntil: string | null
  verified: boolean, suspended: boolean
  /** Bookings made in the last 30 days, and in the 30 before. */
  newBookings: number, previousBookings: number
  monthBookings: number, monthLimit: number | null
  lastBookingAt: string | null, createdAt: string
}
export interface AdminPaymentDto {
  id: string, at: string, vendor: { id: string, name: string, slug: string, phone: string | null, timezone: string }
  kind: 'plan' | 'badge' | 'booking_fee', planId: PlanId | null, amountMinor: number, currency: string
  reference: string | null, source: PaymentProviderName | 'transfer'
  /** Made with the gateway's test keys: no money moved. */
  isTest: boolean
}
export interface OperatorActionDto { id: string, action: OperatorAction, note: string | null, by: string | null, createdAt: string }
export interface VendorDetailDto extends VendorListItemDto {
  currency: string, suspendedAt: string | null, suspendedReason: string | null
  bookingEnabled: boolean, verificationStatus: VerificationStatus | 'none', teamMembers: number, lastSeenAt: string | null
  allTime: { bookings: number, completed: number, cancelled: number, noShows: number, upcoming: number, customers: number, salesMinor: number, paidToUsMinor: number }
  performance: Omit<AnalyticsDto, 'recentCustomers'>
  subscription: SubscriptionDto, payments: AdminPaymentDto[], history: OperatorActionDto[]
}
export interface AdminOverviewDto {
  currency: string
  /** The gateway runs on test keys, so nothing paid online is real money yet. */
  testMode: boolean
  totals: {
    incomeMinor: number, previousIncomeMinor: number, allIncomeMinor: number, testIncomeMinor: number
    vendors: number, newVendors: number, previousNewVendors: number, activeVendors: number
    bookings: number, previousBookings: number
  }
  trend: { date: string, incomeMinor: number, bookings: number, vendors: number }[]
  plans: { id: PlanId, name: string, vendors: number }[]
  segments: Record<VendorSegment, number>
  waitingVerifications: number, unfinishedPayments: number, failedEmails: number
  newest: VendorListItemDto[]
}
