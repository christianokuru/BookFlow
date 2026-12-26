import { z } from 'zod'
import { BOOKING_STATUSES } from '../utils/constants'
import { email, instant, localDate, optionalEmail, optionalPhone, optionalText, pagination, phone, uuid } from './common'

const dateRange = {
  /** Local dates in the business timezone, inclusive, at most 42 days apart. */
  from: localDate,
  to: localDate
}
const withinSixWeeks = [
  (v: { from: string, to: string }) => v.from <= v.to && (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 42,
  { path: ['to'] as PropertyKey[], message: 'Choose a range of up to 42 days.' }
] as const

export const dateRangeQuery = z.object(dateRange).refine(...withinSixWeeks)
export const availabilityQuery = z.object({ ...dateRange, serviceId: uuid, staffId: uuid.optional() }).refine(...withinSixWeeks)
/** With `bookingId`, slots are computed for moving that booking: its own time counts as free. */
export const dashboardAvailabilityQuery = z.object({
  ...dateRange, serviceId: uuid.optional(), staffId: uuid.optional(), bookingId: uuid.optional()
}).refine(...withinSixWeeks).refine(v => v.serviceId || v.bookingId, { path: ['serviceId'], message: 'Choose a service.' })

export const publicBookingInput = z.object({
  serviceId: uuid,
  staffId: uuid.nullish().transform(v => v ?? null),
  startsAt: instant,
  customer: z.object({
    name: z.string().trim().min(2, 'Enter your name.').max(100),
    email,
    phone
  }),
  note: optionalText(500),
  /** Generated once per booking attempt in the browser. */
  idempotencyKey: uuid
})

/** Created by the business: walk-ins and phone bookings. Email or phone is required. */
export const dashboardBookingInput = z.object({
  serviceId: uuid,
  staffId: uuid.nullish().transform(v => v ?? null),
  startsAt: instant,
  customerId: uuid.optional(),
  customer: z.object({
    name: z.string().trim().min(2, 'Enter a name.').max(100),
    email: optionalEmail,
    phone: optionalPhone
  }).refine(v => v.email || v.phone, { path: ['phone'], message: 'Add an email or phone number.' }).optional(),
  note: optionalText(500),
  idempotencyKey: uuid
}).refine(v => !!v.customerId !== !!v.customer, { path: ['customer'], message: 'Choose a customer or enter their details.' })

export const rescheduleInput = z.object({ startsAt: instant, staffId: uuid.nullish().transform(v => v ?? null) })
export const customerRescheduleInput = z.object({ startsAt: instant })
export const cancelInput = z.object({ reason: optionalText(300) })
export const changeStatusInput = z.object({ status: z.enum(BOOKING_STATUSES), reason: optionalText(300) })

export const bookingListQuery = pagination.extend({
  status: z.enum(BOOKING_STATUSES).optional(),
  staffId: uuid.optional(),
  serviceId: uuid.optional(),
  customerId: uuid.optional(),
  /** Local dates in the business timezone, inclusive. */
  from: localDate.optional(),
  to: localDate.optional(),
  /** Matches reference, customer name, email or phone. */
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['starts_asc', 'starts_desc', 'created_desc']).default('starts_asc')
})
