import { z } from 'zod'
import { moneyMinor, optionalText, uuid } from './common'

const fields = z.object({
  name: z.string().trim().min(2, 'Enter a service name.').max(100),
  description: optionalText(1000),
  priceMinor: moneyMinor,
  depositMinor: moneyMinor,
  durationMinutes: z.number().int().min(5, 'At least 5 minutes.').max(1440),
  bufferMinutes: z.number().int().min(0).max(480),
  imageAssetId: uuid.nullable(),
  isActive: z.boolean()
})

export const serviceInput = fields
  .extend({
    depositMinor: moneyMinor.default(0),
    bufferMinutes: fields.shape.bufferMinutes.default(0),
    imageAssetId: uuid.nullable().default(null),
    isActive: z.boolean().default(true)
  })
  .refine(v => v.depositMinor <= v.priceMinor, { path: ['depositMinor'], message: 'Deposit cannot exceed the price.' })

/** Deposit <= price is re-checked in the service layer against the merged record. */
export const updateServiceInput = fields.partial()
export const reorderServicesInput = z.object({ ids: z.array(uuid).min(1).max(200) })
