import { z } from 'zod'
import { optionalEmail, optionalPhone, pagination } from './common'

const fields = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  email: optionalEmail,
  phone: optionalPhone
})
export const customerInput = fields.refine(v => v.email || v.phone, { path: ['phone'], message: 'Add an email or phone number.' })
export const customerListQuery = pagination.extend({
  search: z.string().trim().max(100).optional(),
  sort: z.enum(['recent', 'name', 'bookings']).default('recent')
})
export const customerNoteInput = z.object({ body: z.string().trim().min(1, 'Write a note.').max(2000) })
