import { z } from 'zod'
import { PLAN_IDS, VENDOR_SEGMENTS } from '../utils/constants'
import { optionalText, pagination } from './common'

export const vendorListQuery = pagination.extend({
  search: z.string().trim().max(100).optional(),
  segment: z.enum(VENDOR_SEGMENTS).default('all'),
  sort: z.enum(['newest', 'bookings', 'activity', 'name']).default('newest')
})
export const adminPaymentsQuery = pagination.extend({ status: z.enum(['paid', 'unfinished']).default('paid') })

export const suspendInput = z.object({ reason: z.string().trim().min(5, 'Tell the vendor why.').max(500) })
export const vendorNoteInput = z.object({ body: z.string().trim().min(1, 'Write a note.').max(1000) })
export const vendorPlanInput = z.object({
  planId: z.enum(PLAN_IDS),
  months: z.number().int().min(1).max(12).default(1),
  /** `transfer`: the money arrived outside BookFlow and gets an invoice. */
  payment: z.enum(['gift', 'transfer']),
  reference: optionalText(100)
}).refine(v => v.planId === 'free' || v.payment === 'gift' || !!v.reference, { path: ['reference'], message: 'Enter the bank reference.' })
