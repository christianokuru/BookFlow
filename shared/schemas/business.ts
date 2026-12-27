import { z } from 'zod'
import { BUSINESS_CATEGORIES, CURRENCIES, RESERVED_SLUGS } from '../utils/constants'
import { email, instant, localDate, minuteOfDay, optionalPhone, optionalText, timezone, uuid, weekday } from './common'

export const slug = z.string().trim().toLowerCase()
  .min(3, 'Use at least 3 characters.').max(60)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens.')
  .refine(v => !RESERVED_SLUGS.has(v), 'That link is reserved.')

export const businessProfileInput = z.object({
  name: z.string().trim().min(2, 'Enter your business name.').max(100)
    // Only BookFlow gives out the Verified badge.
    .refine(v => !/\bverified\b|[\u2713\u2714\u2705\u2611]/iu.test(v), 'Leave out "verified" and check marks.'),
  category: z.enum(BUSINESS_CATEGORIES, 'Choose a category.'),
  description: optionalText(1000),
  email,
  phone: optionalPhone,
  address: optionalText(200),
  city: optionalText(100),
  timezone,
  currency: z.enum(CURRENCIES),
  slug
})
export const createBusinessInput = businessProfileInput.extend({
  timezone: timezone.default('Africa/Lagos'),
  currency: z.enum(CURRENCIES).default('NGN')
})
export const updateBusinessInput = businessProfileInput.partial()

export const updateSettingsInput = z.object({
  bookingEnabled: z.boolean(),
  autoConfirm: z.boolean(),
  slotIntervalMinutes: z.number().int().min(5).max(240),
  minNoticeMinutes: z.number().int().min(0).max(43_200),
  maxAdvanceDays: z.number().int().min(1).max(365),
  allowCustomerCancel: z.boolean(),
  allowCustomerReschedule: z.boolean(),
  changeWindowHours: z.number().int().min(0).max(720),
  reminderHoursBefore: z.number().int().min(0).max(168),
  cancellationPolicy: optionalText(2000),
  bookingInstructions: optionalText(2000),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour.')
}).partial()

const range = { startsAt: minuteOfDay, endsAt: minuteOfDay }
export const breakInput = z.object(range).refine(v => v.startsAt < v.endsAt, { path: ['endsAt'], message: 'Break must end after it starts.' })

/** Replaces the whole weekly schedule. Weekdays left out are closed. */
export const weeklyScheduleInput = z.object({
  days: z.array(z.object({
    weekday,
    opensAt: minuteOfDay,
    closesAt: minuteOfDay,
    breaks: z.array(breakInput).max(6).default([])
  }).superRefine((day, issue) => {
    if (day.opensAt >= day.closesAt) issue.addIssue({ code: 'custom', path: ['closesAt'], message: 'Closing time must be after opening time.' })
    const sorted = [...day.breaks].sort((a, b) => a.startsAt - b.startsAt)
    sorted.forEach((b, i) => {
      if (b.startsAt < day.opensAt || b.endsAt > day.closesAt) issue.addIssue({ code: 'custom', path: ['breaks'], message: 'Breaks must be within opening hours.' })
      if (i > 0 && b.startsAt < sorted[i - 1]!.endsAt) issue.addIssue({ code: 'custom', path: ['breaks'], message: 'Breaks cannot overlap.' })
    })
  })).max(7).refine(days => new Set(days.map(d => d.weekday)).size === days.length, 'Each weekday can appear once.')
})

export const exceptionInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('closed'), date: localDate, reason: optionalText(200) }),
  z.object({ kind: z.literal('custom_hours'), date: localDate, opensAt: minuteOfDay, closesAt: minuteOfDay, reason: optionalText(200) })
]).refine(v => v.kind === 'closed' || v.opensAt < v.closesAt, { path: ['closesAt'], message: 'Closing time must be after opening time.' })

export const blockedPeriodInput = z.object({
  staffId: uuid.nullish().transform(v => v ?? null),
  startsAt: instant,
  endsAt: instant,
  reason: optionalText(200)
}).refine(v => Date.parse(v.startsAt) < Date.parse(v.endsAt), { path: ['endsAt'], message: 'End must be after start.' })

export const staffInput = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  title: optionalText(100),
  isActive: z.boolean().default(true)
})
export const updateStaffInput = z.object({
  name: z.string().trim().min(2, 'Enter a name.').max(100),
  title: optionalText(100),
  isActive: z.boolean()
}).partial()

export const inviteInput = z.object({ email, role: z.enum(['admin', 'staff']) })
export const updateMemberInput = z.object({ role: z.enum(['admin', 'staff']) })
export const acceptInvitationInput = z.object({ token: z.string().min(20).max(100) })
