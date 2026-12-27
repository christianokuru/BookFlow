export const BUSINESS_CATEGORIES = [
  'makeup_artist', 'photographer', 'barber', 'hairstylist', 'event_decorator',
  'cleaning', 'tutor', 'personal_trainer', 'beauty', 'other'
] as const
export type BusinessCategory = (typeof BUSINESS_CATEGORIES)[number]

export const BUSINESS_CATEGORY_LABELS: Record<BusinessCategory, string> = {
  makeup_artist: 'Makeup artist',
  photographer: 'Photographer',
  barber: 'Barber',
  hairstylist: 'Hairstylist',
  event_decorator: 'Event decorator',
  cleaning: 'Cleaning business',
  tutor: 'Private tutor',
  personal_trainer: 'Personal trainer',
  beauty: 'Beauty professional',
  other: 'Other'
}

export const ROLES = ['owner', 'admin', 'staff'] as const
export type Role = (typeof ROLES)[number]

export const BOOKING_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'no_show'] as const
export type BookingStatus = (typeof BOOKING_STATUSES)[number]

export const PAYMENT_STATUSES = ['unpaid', 'partially_paid', 'paid', 'refunded'] as const
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]

/** Methods a member may record by hand. `card` is only ever written for a charge the gateway has verified. */
export const MANUAL_PAYMENT_METHODS = ['cash', 'bank_transfer', 'pos', 'other'] as const
export const PAYMENT_METHODS = [...MANUAL_PAYMENT_METHODS, 'card'] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]

export const PAYMENT_PROVIDERS = ['manual', 'paystack', 'flutterwave'] as const
export type PaymentProviderName = (typeof PAYMENT_PROVIDERS)[number]

export const PLAN_IDS = ['free', 'starter', 'professional', 'business'] as const
export type PlanId = (typeof PLAN_IDS)[number]

export const SUBSCRIPTION_STATUSES = ['active', 'past_due', 'cancelled'] as const
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number]

export const EMAIL_TEMPLATES = [
  'verify_email', 'reset_password', 'member_invitation',
  'booking_pending', 'booking_confirmed', 'booking_cancelled', 'booking_rescheduled', 'booking_reminder',
  'owner_new_booking', 'owner_booking_cancelled', 'owner_booking_rescheduled', 'owner_payment_received', 'owner_payout_changed',
  'owner_verification', 'operator_verification', 'owner_account_notice', 'owner_plan_ending'
] as const
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number]

export const EMAIL_STATUSES = ['queued', 'sending', 'sent', 'delivered', 'bounced', 'complained', 'failed', 'skipped'] as const
export type EmailStatus = (typeof EMAIL_STATUSES)[number]

/** `details_needed`: paid for, and waiting for the owner to send their details, the first time or again. */
export const VERIFICATION_STATUSES = ['details_needed', 'submitted', 'approved', 'refused'] as const
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number]
export const VERIFICATION_PHOTOS = ['id', 'selfie'] as const
export type VerificationPhoto = (typeof VERIFICATION_PHOTOS)[number]
export const ID_TYPES = ['nin', 'passport', 'drivers_licence', 'voters_card'] as const
export type IdType = (typeof ID_TYPES)[number]
export const ID_TYPE_LABELS: Record<IdType, string> = {
  nin: 'National ID (NIN)', passport: 'International passport', drivers_licence: 'Driver\'s licence', voters_card: 'Voter\'s card'
}
/** Paid once, for the check itself. */
export const VERIFICATION_FEE = { amountMinor: 500_000, currency: 'NGN' } as const

/** What the people who run BookFlow have done to a business, kept as its history. */
export const OPERATOR_ACTIONS = [
  'suspended', 'reinstated', 'plan_changed', 'note', 'verification_approved', 'verification_returned', 'verification_refused'
] as const
export type OperatorAction = (typeof OPERATOR_ACTIONS)[number]
/** Groups of vendors worth looking at. What puts a vendor in one is defined in server/modules/admin/vendors.ts. */
export const VENDOR_SEGMENTS = ['all', 'paid', 'ending', 'upgrade', 'quiet', 'stuck', 'verified', 'suspended'] as const
export type VendorSegment = (typeof VENDOR_SEGMENTS)[number]
/** BookFlow's own books are kept in Lagos time and naira. */
export const PLATFORM = { timezone: 'Africa/Lagos', currency: 'NGN' } as const

export const CURRENCIES = ['NGN', 'GHS', 'KES', 'ZAR', 'USD', 'GBP', 'EUR'] as const
export type Currency = (typeof CURRENCIES)[number]

/** Slugs live at the URL root (/ada-beauty), so anything the app routes itself is reserved. */
export const RESERVED_SLUGS = new Set([
  'api', 'app', 'admin', 'administrator', 'about', 'account', 'assets', 'auth', 'billing', 'blog', 'book', 'booking', 'bookings',
  'bookflow', 'business', 'businesses', 'contact', 'dashboard', 'demo', 'docs', 'explore', 'features', 'forgot-password', 'help',
  'home', 'icon', 'invite', 'invitations', 'legal', 'login', 'logout', 'manage', 'media', 'offline', 'onboarding', 'pricing',
  'privacy', 'register', 'reset-password', 'robots', 'security', 'settings', 'signin', 'signup', 'sitemap', 'static', 'status',
  'support', 'terms', 'verify-email', 'www', '_nuxt', '__nuxt', 'sw', 'workbox', 'manifest'
])

export const WEEKDAYS = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 7, label: 'Sunday', short: 'Sun' }
] as const
