import { z } from 'zod'
import { isValidTimezone } from '../utils/time'

export const uuid = z.uuid('Invalid identifier.')
export const email = z.string().trim().toLowerCase().max(254).pipe(z.email('Enter a valid email address.'))
/** Permissive international format; accepts local Nigerian numbers such as 0803 123 4567. */
export const phone = z.string().trim().regex(/^\+?[0-9][0-9\s().-]{6,19}$/, 'Enter a valid phone number.')
export const timezone = z.string().max(64).refine(isValidTimezone, 'Unknown timezone.')
export const moneyMinor = z.number().int('Enter a valid amount.').min(0, 'Amount cannot be negative.').max(100_000_000_00, 'Amount is too large.')
/** Keeps dates inside what both Postgres and JavaScript represent safely. */
const plausibleYear = (value: string) => value >= '2000' && value < '2101'
export const localDate = z.iso.date('Use a valid date.').refine(plausibleYear, 'Use a valid date.')
export const instant = z.iso.datetime({ offset: true, error: 'Use a valid date and time.' }).refine(plausibleYear, 'Use a valid date and time.')
/** Minutes from local midnight. */
export const minuteOfDay = z.number().int().min(0).max(1440)
export const weekday = z.number().int().min(1).max(7)

/** Trimmed text; blank becomes null. */
export const optionalText = (max: number) =>
  z.string().trim().max(max, `Keep this under ${max} characters.`).nullish().transform(v => v || null)
export const optionalPhone = z.union([phone, z.literal('').transform(() => null), z.null()]).optional().transform(v => v ?? null)
export const optionalEmail = z.union([email, z.literal('').transform(() => null), z.null()]).optional().transform(v => v ?? null)

export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20)
})
export const queryBoolean = z.enum(['true', 'false']).transform(v => v === 'true')
