import { sql } from 'drizzle-orm'
import {
  bigint, boolean, check, customType, date, foreignKey, index, integer, jsonb, pgEnum, pgTable, primaryKey,
  smallint, text, timestamp, unique, uniqueIndex, uuid
} from 'drizzle-orm/pg-core'
import {
  BOOKING_STATUSES, BUSINESS_CATEGORIES, EMAIL_STATUSES, EMAIL_TEMPLATES, ID_TYPES, OPERATOR_ACTIONS, PAYMENT_METHODS, PAYMENT_PROVIDERS,
  PAYMENT_STATUSES, ROLES, SUBSCRIPTION_STATUSES, VERIFICATION_PHOTOS, VERIFICATION_STATUSES
} from '../../../shared/utils/constants'
import { user } from './auth'

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })
const money = (name: string) => bigint(name, { mode: 'number' })
const id = () => uuid('id').primaryKey().defaultRandom()
const createdAt = () => ts('created_at').notNull().defaultNow()
const updatedAt = () => ts('updated_at').notNull().defaultNow().$onUpdate(() => new Date())
const businessId = () => uuid('business_id').notNull().references(() => businesses.id, { onDelete: 'cascade' })
const bytea = customType<{ data: Uint8Array, driverData: Buffer }>({
  dataType: () => 'bytea',
  toDriver: value => Buffer.from(value)
})

export const roleEnum = pgEnum('member_role', ROLES)
export const categoryEnum = pgEnum('business_category', BUSINESS_CATEGORIES)
export const bookingStatusEnum = pgEnum('booking_status', BOOKING_STATUSES)
export const bookingSourceEnum = pgEnum('booking_source', ['public', 'dashboard'])
export const bookingEventEnum = pgEnum('booking_event', ['created', 'status_changed', 'rescheduled'])
export const actorEnum = pgEnum('actor_type', ['customer', 'member', 'system'])
export const exceptionKindEnum = pgEnum('exception_kind', ['closed', 'custom_hours'])
export const paymentStatusEnum = pgEnum('payment_status', PAYMENT_STATUSES)
export const paymentMethodEnum = pgEnum('payment_method', PAYMENT_METHODS)
export const paymentProviderEnum = pgEnum('payment_provider', PAYMENT_PROVIDERS)
export const transactionKindEnum = pgEnum('transaction_kind', ['payment', 'refund'])
export const transactionStatusEnum = pgEnum('transaction_status', ['pending', 'succeeded', 'failed'])
export const subscriptionStatusEnum = pgEnum('subscription_status', SUBSCRIPTION_STATUSES)
export const emailTemplateEnum = pgEnum('email_template', EMAIL_TEMPLATES)
export const emailStatusEnum = pgEnum('email_status', EMAIL_STATUSES)

// ───────────────────────────── Tenants ─────────────────────────────

export const businesses = pgTable('businesses', {
  id: id(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  category: categoryEnum('category').notNull(),
  description: text('description'),
  email: text('email').notNull(),
  phone: text('phone'),
  address: text('address'),
  city: text('city'),
  timezone: text('timezone').notNull().default('Africa/Lagos'),
  currency: text('currency').notNull().default('NGN'),
  logoAssetId: uuid('logo_asset_id'),
  /** Taken offline by the operator: no public page, no new bookings, no badge. */
  suspendedAt: ts('suspended_at'),
  suspendedReason: text('suspended_reason'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  check('businesses_slug_format', sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(${t.slug}) BETWEEN 3 AND 60`),
  check('businesses_currency_format', sql`${t.currency} ~ '^[A-Z]{3}$'`),
  check('businesses_suspension', sql`(${t.suspendedAt} IS NULL) = (${t.suspendedReason} IS NULL)`)
])

/** Links a business has used before. They keep leading to it, so nothing it has printed or shared stops working. */
export const businessSlugAliases = pgTable('business_slug_aliases', {
  slug: text('slug').primaryKey(),
  businessId: businessId(),
  createdAt: createdAt()
}, t => [index('slug_aliases_business_idx').on(t.businessId)])

export const businessSettings = pgTable('business_settings', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id, { onDelete: 'cascade' }),
  bookingEnabled: boolean('booking_enabled').notNull().default(true),
  autoConfirm: boolean('auto_confirm').notNull().default(false),
  slotIntervalMinutes: smallint('slot_interval_minutes').notNull().default(30),
  minNoticeMinutes: integer('min_notice_minutes').notNull().default(120),
  maxAdvanceDays: smallint('max_advance_days').notNull().default(60),
  allowCustomerCancel: boolean('allow_customer_cancel').notNull().default(true),
  allowCustomerReschedule: boolean('allow_customer_reschedule').notNull().default(true),
  /** Customers can no longer cancel/reschedule themselves once inside this window. */
  changeWindowHours: smallint('change_window_hours').notNull().default(24),
  reminderHoursBefore: smallint('reminder_hours_before').notNull().default(24),
  cancellationPolicy: text('cancellation_policy'),
  bookingInstructions: text('booking_instructions'),
  brandColor: text('brand_color').notNull().default('#a855f7'),
  updatedAt: updatedAt()
}, t => [
  check('settings_slot_interval', sql`${t.slotIntervalMinutes} BETWEEN 5 AND 240`),
  check('settings_min_notice', sql`${t.minNoticeMinutes} BETWEEN 0 AND 43200`),
  check('settings_max_advance', sql`${t.maxAdvanceDays} BETWEEN 1 AND 365`),
  check('settings_change_window', sql`${t.changeWindowHours} BETWEEN 0 AND 720`),
  check('settings_reminder', sql`${t.reminderHoursBefore} BETWEEN 0 AND 168`),
  check('settings_brand_color', sql`${t.brandColor} ~ '^#[0-9a-fA-F]{6}$'`)
])

export const memberships = pgTable('business_memberships', {
  id: id(),
  businessId: businessId(),
  userId: uuid('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  role: roleEnum('role').notNull(),
  createdAt: createdAt()
}, t => [
  unique('memberships_business_user_uq').on(t.businessId, t.userId),
  index('memberships_user_idx').on(t.userId)
])

export const invitations = pgTable('invitations', {
  id: id(),
  businessId: businessId(),
  email: text('email').notNull(),
  role: roleEnum('role').notNull(),
  /** SHA-256 of the emailed token. The raw token is never stored. */
  tokenHash: text('token_hash').notNull().unique(),
  invitedBy: uuid('invited_by').references(() => user.id, { onDelete: 'set null' }),
  expiresAt: ts('expires_at').notNull(),
  acceptedAt: ts('accepted_at'),
  revokedAt: ts('revoked_at'),
  createdAt: createdAt()
}, t => [
  uniqueIndex('invitations_open_uq').on(t.businessId, sql`lower(${t.email})`).where(sql`${t.acceptedAt} IS NULL AND ${t.revokedAt} IS NULL`),
  check('invitations_role', sql`${t.role} <> 'owner'`)
])

/** Bookable people/calendars. Optionally linked to a login through `userId`. */
export const staffMembers = pgTable('staff_members', {
  id: id(),
  businessId: businessId(),
  userId: uuid('user_id').references(() => user.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  title: text('title'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [unique('staff_tenant_uq').on(t.businessId, t.id)])

/** Small, client-compressed images. Kept in Postgres to avoid extra infrastructure in the MVP. */
export const mediaAssets = pgTable('media_assets', {
  id: id(),
  businessId: businessId(),
  contentType: text('content_type').notNull(),
  size: integer('size').notNull(),
  data: bytea('data').notNull(),
  createdBy: uuid('created_by').references(() => user.id, { onDelete: 'set null' }),
  createdAt: createdAt()
}, t => [
  unique('media_tenant_uq').on(t.businessId, t.id),
  check('media_size', sql`${t.size} BETWEEN 1 AND 524288`),
  check('media_type', sql`${t.contentType} IN ('image/png', 'image/jpeg', 'image/webp')`)
])

export const services = pgTable('services', {
  id: id(),
  businessId: businessId(),
  name: text('name').notNull(),
  description: text('description'),
  priceMinor: money('price_minor').notNull(),
  depositMinor: money('deposit_minor').notNull().default(0),
  durationMinutes: smallint('duration_minutes').notNull(),
  bufferMinutes: smallint('buffer_minutes').notNull().default(0),
  imageAssetId: uuid('image_asset_id'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  /** Soft delete: past bookings keep a valid reference. */
  deletedAt: ts('deleted_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  unique('services_tenant_uq').on(t.businessId, t.id),
  check('services_price', sql`${t.priceMinor} >= 0`),
  check('services_deposit', sql`${t.depositMinor} >= 0 AND ${t.depositMinor} <= ${t.priceMinor}`),
  check('services_duration', sql`${t.durationMinutes} BETWEEN 5 AND 1440`),
  check('services_buffer', sql`${t.bufferMinutes} BETWEEN 0 AND 480`)
])

// ─────────────────────────── Availability ───────────────────────────

/** Weekly schedule. A weekday with no row is closed. Minutes are local time in the business timezone. */
export const businessHours = pgTable('business_hours', {
  businessId: businessId(),
  weekday: smallint('weekday').notNull(),
  opensAt: smallint('opens_at').notNull(),
  closesAt: smallint('closes_at').notNull()
}, t => [
  primaryKey({ columns: [t.businessId, t.weekday] }),
  check('hours_weekday', sql`${t.weekday} BETWEEN 1 AND 7`),
  check('hours_range', sql`${t.opensAt} >= 0 AND ${t.closesAt} <= 1440 AND ${t.opensAt} < ${t.closesAt}`)
])

export const businessBreaks = pgTable('business_breaks', {
  id: id(),
  businessId: businessId(),
  weekday: smallint('weekday').notNull(),
  startsAt: smallint('starts_at').notNull(),
  endsAt: smallint('ends_at').notNull()
}, t => [
  index('breaks_business_idx').on(t.businessId, t.weekday),
  check('breaks_weekday', sql`${t.weekday} BETWEEN 1 AND 7`),
  check('breaks_range', sql`${t.startsAt} >= 0 AND ${t.endsAt} <= 1440 AND ${t.startsAt} < ${t.endsAt}`)
])

/** Date overrides: holidays and blocked dates (`closed`) or temporary hours (`custom_hours`). */
export const availabilityExceptions = pgTable('availability_exceptions', {
  id: id(),
  businessId: businessId(),
  date: date('date', { mode: 'string' }).notNull(),
  kind: exceptionKindEnum('kind').notNull(),
  opensAt: smallint('opens_at'),
  closesAt: smallint('closes_at'),
  reason: text('reason'),
  createdAt: createdAt()
}, t => [
  unique('exceptions_business_date_uq').on(t.businessId, t.date),
  check('exceptions_shape', sql`(${t.kind} = 'closed' AND ${t.opensAt} IS NULL AND ${t.closesAt} IS NULL)
    OR (${t.kind} = 'custom_hours' AND ${t.opensAt} IS NOT NULL AND ${t.closesAt} IS NOT NULL AND ${t.opensAt} >= 0 AND ${t.closesAt} <= 1440 AND ${t.opensAt} < ${t.closesAt})`)
])

/** Arbitrary unavailable period, for one staff member or (null) for everyone. */
export const blockedPeriods = pgTable('blocked_periods', {
  id: id(),
  businessId: businessId(),
  staffId: uuid('staff_id'),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  reason: text('reason'),
  createdAt: createdAt()
}, t => [
  foreignKey({ name: 'blocked_staff_fk', columns: [t.businessId, t.staffId], foreignColumns: [staffMembers.businessId, staffMembers.id] }).onDelete('cascade'),
  index('blocked_business_range_idx').on(t.businessId, t.startsAt, t.endsAt),
  check('blocked_range', sql`${t.startsAt} < ${t.endsAt}`)
])

// ───────────────────────────── Customers ─────────────────────────────

export const customers = pgTable('customers', {
  id: id(),
  businessId: businessId(),
  name: text('name').notNull(),
  email: text('email'),
  phone: text('phone'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  unique('customers_tenant_uq').on(t.businessId, t.id),
  uniqueIndex('customers_business_email_uq').on(t.businessId, sql`lower(${t.email})`).where(sql`${t.email} IS NOT NULL`),
  index('customers_business_created_idx').on(t.businessId, t.createdAt),
  check('customers_contact', sql`${t.email} IS NOT NULL OR ${t.phone} IS NOT NULL`)
])

export const customerNotes = pgTable('customer_notes', {
  id: id(),
  businessId: businessId(),
  customerId: uuid('customer_id').notNull(),
  authorId: uuid('author_id').references(() => user.id, { onDelete: 'set null' }),
  body: text('body').notNull(),
  createdAt: createdAt()
}, t => [
  foreignKey({ name: 'notes_customer_fk', columns: [t.businessId, t.customerId], foreignColumns: [customers.businessId, customers.id] }).onDelete('cascade'),
  index('notes_customer_idx').on(t.customerId, t.createdAt)
])

// ───────────────────────────── Bookings ─────────────────────────────

/**
 * Double booking is prevented by `bookings_no_overlap`, a GiST exclusion constraint
 * added in the SQL migration (Drizzle cannot express it):
 *   EXCLUDE USING gist (staff_id WITH =, tstzrange(starts_at, busy_until) WITH &&)
 *   WHERE (status IN ('pending','confirmed','completed'))
 */
export const bookings = pgTable('bookings', {
  id: id(),
  businessId: businessId(),
  reference: text('reference').notNull().unique(),
  serviceId: uuid('service_id').notNull(),
  staffId: uuid('staff_id').notNull(),
  customerId: uuid('customer_id').notNull(),
  status: bookingStatusEnum('status').notNull(),
  source: bookingSourceEnum('source').notNull(),
  startsAt: ts('starts_at').notNull(),
  endsAt: ts('ends_at').notNull(),
  /** `endsAt` + buffer. The calendar is occupied until this instant. */
  busyUntil: ts('busy_until').notNull(),
  // Snapshot of the service at booking time: later edits must not rewrite history.
  serviceName: text('service_name').notNull(),
  durationMinutes: smallint('duration_minutes').notNull(),
  bufferMinutes: smallint('buffer_minutes').notNull(),
  priceMinor: money('price_minor').notNull(),
  depositMinor: money('deposit_minor').notNull(),
  currency: text('currency').notNull(),
  // Contact details as entered for this booking.
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email'),
  customerPhone: text('customer_phone'),
  customerNote: text('customer_note'),
  cancellationReason: text('cancellation_reason'),
  cancelledAt: ts('cancelled_at'),
  /** Client-generated key that makes a retried submit return the same booking. */
  idempotencyKey: uuid('idempotency_key'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  unique('bookings_tenant_uq').on(t.businessId, t.id),
  unique('bookings_idempotency_uq').on(t.businessId, t.idempotencyKey),
  foreignKey({ name: 'bookings_service_fk', columns: [t.businessId, t.serviceId], foreignColumns: [services.businessId, services.id] }),
  foreignKey({ name: 'bookings_staff_fk', columns: [t.businessId, t.staffId], foreignColumns: [staffMembers.businessId, staffMembers.id] }),
  foreignKey({ name: 'bookings_customer_fk', columns: [t.businessId, t.customerId], foreignColumns: [customers.businessId, customers.id] }),
  index('bookings_business_starts_idx').on(t.businessId, t.startsAt),
  index('bookings_business_status_idx').on(t.businessId, t.status, t.startsAt),
  index('bookings_business_created_idx').on(t.businessId, t.createdAt),
  // For figures over all tenants.
  index('bookings_created_idx').on(t.createdAt),
  index('bookings_customer_idx').on(t.customerId, t.startsAt),
  index('bookings_reminder_idx').on(t.startsAt).where(sql`${t.status} = 'confirmed'`),
  check('bookings_range', sql`${t.startsAt} < ${t.endsAt} AND ${t.endsAt} <= ${t.busyUntil}`),
  check('bookings_money', sql`${t.priceMinor} >= 0 AND ${t.depositMinor} >= 0 AND ${t.depositMinor} <= ${t.priceMinor}`)
])

export const bookingStatusHistory = pgTable('booking_status_history', {
  id: id(),
  businessId: businessId(),
  bookingId: uuid('booking_id').notNull(),
  event: bookingEventEnum('event').notNull(),
  fromStatus: bookingStatusEnum('from_status'),
  toStatus: bookingStatusEnum('to_status').notNull(),
  previousStartsAt: ts('previous_starts_at'),
  newStartsAt: ts('new_starts_at'),
  actor: actorEnum('actor').notNull(),
  actorUserId: uuid('actor_user_id').references(() => user.id, { onDelete: 'set null' }),
  note: text('note'),
  createdAt: createdAt()
}, t => [
  foreignKey({ name: 'history_booking_fk', columns: [t.businessId, t.bookingId], foreignColumns: [bookings.businessId, bookings.id] }).onDelete('cascade'),
  index('history_booking_idx').on(t.bookingId, t.createdAt)
])

// ───────────────────────────── Payments ─────────────────────────────

/** One row per booking. Totals and status are a projection of `payment_transactions`. */
export const payments = pgTable('payments', {
  id: id(),
  businessId: businessId(),
  bookingId: uuid('booking_id').notNull().unique(),
  currency: text('currency').notNull(),
  amountMinor: money('amount_minor').notNull(),
  depositMinor: money('deposit_minor').notNull().default(0),
  paidMinor: money('paid_minor').notNull().default(0),
  refundedMinor: money('refunded_minor').notNull().default(0),
  status: paymentStatusEnum('status').notNull().default('unpaid'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  unique('payments_tenant_uq').on(t.businessId, t.id),
  foreignKey({ name: 'payments_booking_fk', columns: [t.businessId, t.bookingId], foreignColumns: [bookings.businessId, bookings.id] }).onDelete('cascade'),
  index('payments_business_status_idx').on(t.businessId, t.status, t.createdAt),
  check('payments_amounts', sql`${t.amountMinor} >= 0 AND ${t.paidMinor} >= 0 AND ${t.refundedMinor} >= 0 AND ${t.refundedMinor} <= ${t.paidMinor}`)
])

/** Append-only money ledger. */
export const paymentTransactions = pgTable('payment_transactions', {
  id: id(),
  businessId: businessId(),
  paymentId: uuid('payment_id').notNull(),
  kind: transactionKindEnum('kind').notNull(),
  status: transactionStatusEnum('status').notNull(),
  method: paymentMethodEnum('method').notNull(),
  provider: paymentProviderEnum('provider').notNull().default('manual'),
  amountMinor: money('amount_minor').notNull(),
  reference: text('reference'),
  note: text('note'),
  idempotencyKey: uuid('idempotency_key'),
  recordedBy: uuid('recorded_by').references(() => user.id, { onDelete: 'set null' }),
  occurredAt: ts('occurred_at').notNull().defaultNow(),
  createdAt: createdAt()
}, t => [
  foreignKey({ name: 'transactions_payment_fk', columns: [t.businessId, t.paymentId], foreignColumns: [payments.businessId, payments.id] }).onDelete('cascade'),
  uniqueIndex('transactions_provider_ref_uq').on(t.provider, t.kind, t.reference).where(sql`${t.provider} <> 'manual'`),
  unique('transactions_idempotency_uq').on(t.businessId, t.idempotencyKey),
  index('transactions_payment_idx').on(t.paymentId, t.occurredAt),
  index('transactions_business_occurred_idx').on(t.businessId, t.occurredAt),
  check('transactions_amount', sql`${t.amountMinor} > 0`)
])

/** Where the gateway settles a business's online payments. The full account number stays with the gateway. */
export const payoutAccounts = pgTable('payout_accounts', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id, { onDelete: 'cascade' }),
  provider: paymentProviderEnum('provider').notNull(),
  subaccountCode: text('subaccount_code').notNull(),
  bankName: text('bank_name').notNull(),
  accountName: text('account_name').notNull(),
  accountLast4: text('account_last4').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [check('payout_accounts_last4', sql`${t.accountLast4} ~ '^[0-9]{4}$'`)])

// ─────────────────────────── Subscriptions ───────────────────────────

export interface PlanFeatures { removeBranding: boolean, customBrandColor: boolean, teamMembers: boolean }

/** `null` limit = unlimited. Seeded by migration. */
export const plans = pgTable('plans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  priceMinor: money('price_minor').notNull(),
  currency: text('currency').notNull().default('NGN'),
  maxBookingsPerMonth: integer('max_bookings_per_month'),
  maxServices: integer('max_services'),
  maxStaff: integer('max_staff'),
  features: jsonb('features').$type<PlanFeatures>().notNull(),
  onlineFeeMinor: money('online_fee_minor').notNull().default(0),
  sortOrder: smallint('sort_order').notNull()
})

export const subscriptions = pgTable('subscriptions', {
  id: id(),
  businessId: businessId().unique(),
  planId: text('plan_id').notNull().references(() => plans.id),
  status: subscriptionStatusEnum('status').notNull().default('active'),
  currentPeriodStart: ts('current_period_start').notNull().defaultNow(),
  /** Null for the free plan. Paid plans fall back to free limits once this passes. */
  currentPeriodEnd: ts('current_period_end'),
  /** Upgrade/downgrade the owner asked for; applied once payment is confirmed or the period ends. */
  requestedPlanId: text('requested_plan_id').references(() => plans.id),
  requestedAt: ts('requested_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
})

export const subscriptionInvoices = pgTable('subscription_invoices', {
  id: id(),
  businessId: businessId(),
  planId: text('plan_id').notNull().references(() => plans.id),
  amountMinor: money('amount_minor').notNull(),
  currency: text('currency').notNull(),
  status: text('status', { enum: ['paid', 'void'] }).notNull(),
  reference: text('reference'),
  periodStart: ts('period_start').notNull(),
  periodEnd: ts('period_end').notNull(),
  createdAt: createdAt()
}, t => [index('invoices_business_idx').on(t.businessId, t.createdAt)])

/**
 * A payment someone was sent to the gateway for: a customer paying for a booking or a business paying
 * for its plan. The amount stored here is what the verified charge is compared with, and `status`
 * moves to paid exactly once, in the transaction that hands over what was bought.
 */
export const checkouts = pgTable('checkouts', {
  id: id(),
  businessId: businessId(),
  purpose: text('purpose', { enum: ['booking', 'subscription', 'verification'] }).notNull(),
  paymentId: uuid('payment_id'),
  planId: text('plan_id').references(() => plans.id),
  /** How long the plan runs for. Of no meaning to other purposes. */
  months: smallint('months').notNull().default(1),
  provider: paymentProviderEnum('provider').notNull(),
  /** Unguessable: whoever returns from the gateway with it is led to what they paid for. */
  reference: text('reference').notNull().unique(),
  amountMinor: money('amount_minor').notNull(),
  currency: text('currency').notNull(),
  /** BookFlow's own share of a booking payment. */
  platformFeeMinor: money('platform_fee_minor').notNull().default(0),
  /** Hosted payment page. Null until the gateway has accepted the request. */
  url: text('url'),
  status: text('status', { enum: ['open', 'paid'] }).notNull().default('open'),
  /** Started with the gateway's test keys: no money moves. */
  isTest: boolean('is_test').notNull().default(false),
  paidAt: ts('paid_at'),
  createdAt: createdAt()
}, t => [
  foreignKey({ name: 'checkouts_payment_fk', columns: [t.businessId, t.paymentId], foreignColumns: [payments.businessId, payments.id] }).onDelete('cascade'),
  index('checkouts_business_idx').on(t.businessId, t.createdAt),
  index('checkouts_payment_idx').on(t.paymentId),
  index('checkouts_open_idx').on(t.createdAt).where(sql`${t.status} = 'open'`),
  check('checkouts_target', sql`(${t.purpose} = 'booking' AND ${t.paymentId} IS NOT NULL AND ${t.planId} IS NULL)
    OR (${t.purpose} = 'subscription' AND ${t.planId} IS NOT NULL AND ${t.paymentId} IS NULL)
    OR (${t.purpose} = 'verification' AND ${t.planId} IS NULL AND ${t.paymentId} IS NULL)`),
  check('checkouts_amounts', sql`${t.amountMinor} > 0 AND ${t.platformFeeMinor} >= 0 AND ${t.platformFeeMinor} <= ${t.amountMinor}`)
])

// ─────────────────────────── Verification ───────────────────────────

/** One row per business that has paid for a check. Kept after the decision; the photos are not. */
export const verifications = pgTable('verifications', {
  businessId: uuid('business_id').primaryKey().references(() => businesses.id, { onDelete: 'cascade' }),
  status: text('status', { enum: VERIFICATION_STATUSES }).notNull().default('details_needed'),
  /** The name that was checked. The badge is only valid under it. */
  businessName: text('business_name'),
  legalName: text('legal_name'),
  idType: text('id_type', { enum: ID_TYPES }),
  registrationNumber: text('registration_number'),
  profileUrl: text('profile_url'),
  submittedBy: uuid('submitted_by').references(() => user.id, { onDelete: 'set null' }),
  submittedAt: ts('submitted_at'),
  /** The operator's words to the owner. */
  note: text('note'),
  decidedBy: uuid('decided_by').references(() => user.id, { onDelete: 'set null' }),
  decidedAt: ts('decided_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  index('verifications_status_idx').on(t.status, t.submittedAt),
  check('verifications_status', sql`${t.status} IN ('details_needed', 'submitted', 'approved', 'refused')`),
  check('verifications_complete', sql`${t.status} NOT IN ('submitted', 'approved') OR (${t.businessName} IS NOT NULL
    AND ${t.legalName} IS NOT NULL AND ${t.idType} IS NOT NULL AND ${t.profileUrl} IS NOT NULL AND ${t.submittedAt} IS NOT NULL)`)
])

/** Encrypted photos of an identity document. Deleted with the decision, see modules/verification/photos.ts. */
export const verificationPhotos = pgTable('verification_photos', {
  businessId: uuid('business_id').notNull().references(() => verifications.businessId, { onDelete: 'cascade' }),
  kind: text('kind', { enum: VERIFICATION_PHOTOS }).notNull(),
  contentType: text('content_type').notNull(),
  data: bytea('data').notNull(),
  createdAt: createdAt()
}, t => [
  primaryKey({ columns: [t.businessId, t.kind] }),
  check('verification_photos_kind', sql`${t.kind} IN ('id', 'selfie')`)
])

// ───────────────────────────── Operator ─────────────────────────────

/** What the people who run BookFlow did to a business, and their notes about it. Never shown to the business. */
export const operatorActions = pgTable('operator_actions', {
  id: id(),
  businessId: businessId(),
  operatorId: uuid('operator_id').references(() => user.id, { onDelete: 'set null' }),
  action: text('action', { enum: OPERATOR_ACTIONS }).notNull(),
  note: text('note'),
  createdAt: createdAt()
}, t => [index('operator_actions_business_idx').on(t.businessId, t.createdAt)])

// ─────────────────────────── Notifications ───────────────────────────

/** Transactional outbox: rows are written in the same transaction as the change they announce. */
export const emailNotifications = pgTable('email_notifications', {
  id: id(),
  businessId: uuid('business_id').references(() => businesses.id, { onDelete: 'cascade' }),
  bookingId: uuid('booking_id').references(() => bookings.id, { onDelete: 'cascade' }),
  template: emailTemplateEnum('template').notNull(),
  recipient: text('recipient').notNull(),
  /** Render data. Never contains auth tokens or links; those emails are sent inline and only tracked here. */
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  /** Also used as the Resend idempotency key. */
  dedupeKey: text('dedupe_key').notNull().unique(),
  status: emailStatusEnum('status').notNull().default('queued'),
  attempts: smallint('attempts').notNull().default(0),
  nextAttemptAt: ts('next_attempt_at').notNull().defaultNow(),
  lastError: text('last_error'),
  providerMessageId: text('provider_message_id').unique(),
  sentAt: ts('sent_at'),
  createdAt: createdAt(),
  updatedAt: updatedAt()
}, t => [
  index('emails_due_idx').on(t.nextAttemptAt).where(sql`${t.status} IN ('queued', 'sending')`),
  index('emails_business_idx').on(t.businessId, t.createdAt)
])

/** Fixed-window counters for unauthenticated writes. */
export const requestLimits = pgTable('request_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull(),
  resetAt: ts('reset_at').notNull()
}, t => [index('request_limits_reset_idx').on(t.resetAt)])
