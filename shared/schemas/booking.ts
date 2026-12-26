import { z } from 'zod'
import { BOOKING_STATUSES } from '../utils/constants'
import { email, instant, localDate, optionalEmail, optionalPhone, optionalText, pagination, phone, uuid } from './common'

export const availabilityQuery = z.object({
  serviceId: uuid,
  staffId: uuid.optional(),
  /** Local dates in the business timezone, inclusive, at most 42 days apart. */
  from: localDate,
  to: localDate
}).refine(v => v.from <= v.to && (Date.parse(v.to) - Date.parse(v.from)) / 86_400_000 <= 42, { path: ['to'], message: 'Choose a range of up to 42 days.' })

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
