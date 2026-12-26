import { DateTime } from 'luxon'
import type { DayAvailabilityDto } from '../../../shared/types/api'

/** Minutes are local time in the business timezone. */
export interface WeekdayRange { weekday: number, startsAt: number, endsAt: number }
export interface DateException { date: string, kind: 'closed' | 'custom_hours', opensAt: number | null, closesAt: number | null }

/** When the business is open and who can be booked. `staffIds` is in display order. */
export interface Schedule {
  hours: WeekdayRange[]
  breaks: WeekdayRange[]
  exceptions: DateException[]
  staffIds: string[]
}

/** What is already taken. Ranges are half-open: one may start the instant another ends. */
export interface Occupancy {
  /** `staffId: null` blocks everyone. */
  blocks: { staffId: string | null, startsAt: Date, endsAt: Date }[]
  bookings: { staffId: string, startsAt: Date, busyUntil: Date }[]
}

export interface SlotRules {
  timezone: string
  durationMinutes: number
  bufferMinutes: number
  slotIntervalMinutes: number
  minNoticeMinutes: number
  maxAdvanceDays: number
  now: Date
}

export type SlotInput = Schedule & Occupancy & SlotRules

interface Range { start: number, end: number }
interface OfferedSlot extends Range { freeStaffIds: string[] }

const MINUTE = 60_000
const MINUTES_PER_DAY = 1440

const overlaps = (a: Range, b: Range) => a.start < b.end && b.start < a.end
const toRange = (startsAt: Date, endsAt: Date): Range => ({ start: startsAt.getTime(), end: endsAt.getTime() })

/** Bookable days for the business: today through `maxAdvanceDays` ahead. */
function bookingWindow({ now, timezone, maxAdvanceDays }: SlotRules) {
  const today = DateTime.fromJSDate(now, { zone: timezone }).startOf('day')
  return { first: today, last: today.plus({ days: maxAdvanceDays }) }
}

/**
 * Converts wall-clock minutes of one day to instants. Days with a DST change go through Luxon
 * for every value; all others are plain arithmetic, which keeps long ranges cheap.
 */
function dayClock(day: DateTime) {
  const start = day.toMillis()
  const end = day.plus({ days: 1 }).startOf('day').toMillis()
  if (end - start === MINUTES_PER_DAY * MINUTE) {
    return { start, end, instant: (minute: number) => start + minute * MINUTE, exists: () => true }
  }
  const at = (minute: number) => day.set({ hour: Math.floor(minute / 60), minute: minute % 60 })
  return {
    start,
    end,
    instant: (minute: number) => minute === MINUTES_PER_DAY ? end : at(minute).toMillis(),
    /** False for wall-clock times skipped when clocks go forward. */
    exists: (minute: number) => at(minute).hour * 60 + at(minute).minute === minute
  }
}

function openingHours({ hours, exceptions }: Schedule, day: DateTime) {
  const date = day.toISODate()
  const exception = exceptions.find(e => e.date === date)
  if (!exception) return hours.find(h => h.weekday === day.weekday) ?? null
  if (exception.opensAt === null || exception.closesAt === null) return null
  return { startsAt: exception.opensAt, endsAt: exception.closesAt }
}

function* offeredSlots(input: SlotInput, day: DateTime): Generator<OfferedSlot> {
  const open = openingHours(input, day)
  if (!open) return

  const clock = dayClock(day)
  const closesAt = clock.instant(open.endsAt)
  const notBefore = input.now.getTime() + input.minNoticeMinutes * MINUTE
  const duration = input.durationMinutes * MINUTE
  const buffer = input.bufferMinutes * MINUTE

  const breaks = input.breaks
    .filter(b => b.weekday === day.weekday)
    .map(b => ({ start: clock.instant(b.startsAt), end: clock.instant(b.endsAt) }))
  const relevant = { start: clock.start, end: clock.end + buffer }
  const blocks = input.blocks
    .map(b => ({ staffId: b.staffId, ...toRange(b.startsAt, b.endsAt) }))
    .filter(b => overlaps(b, relevant))
  const bookings = input.bookings
    .map(b => ({ staffId: b.staffId, ...toRange(b.startsAt, b.busyUntil) }))
    .filter(b => overlaps(b, relevant))
  const calendars = input.staffIds.map(id => ({
    id,
    blocks: blocks.filter(b => b.staffId === null || b.staffId === id),
    bookings: bookings.filter(b => b.staffId === id)
  }))

  for (let minute = open.startsAt; minute < open.endsAt; minute += input.slotIntervalMinutes) {
    if (!clock.exists(minute)) continue
    const start = clock.instant(minute)
    const slot = { start, end: start + duration }
    if (slot.end > closesAt) break
    if (start < notBefore || breaks.some(b => overlaps(b, slot))) continue

    // The buffer is clean-up time: it may run past closing or into a break, never into a booking.
    const busy = { start, end: slot.end + buffer }
    const freeStaffIds = calendars
      .filter(c => !c.blocks.some(b => overlaps(b, slot)) && !c.bookings.some(b => overlaps(b, busy)))
      .map(c => c.id)
    if (freeStaffIds.length) yield { ...slot, freeStaffIds }
  }
}

/** Offered slots for each local date in `from`..`to`, clamped to the booking window. */
export function generateAvailability(input: SlotInput, from: string, to: string): DayAvailabilityDto[] {
  const { first, last } = bookingWindow(input)
  const zone = { zone: input.timezone }
  const end = DateTime.min(DateTime.fromISO(to, zone).startOf('day'), last)
  const days: DayAvailabilityDto[] = []
  for (let day = DateTime.max(DateTime.fromISO(from, zone).startOf('day'), first); day <= end; day = day.plus({ days: 1 }).startOf('day')) {
    days.push({
      date: day.toISODate()!,
      slots: Array.from(offeredSlots(input, day), s => ({
        startsAt: new Date(s.start).toISOString(),
        endsAt: new Date(s.end).toISOString()
      }))
    })
  }
  return days
}

/**
 * Staff who can take a booking at exactly this instant, least busy that day first.
 * Empty when the instant is not an offered slot.
 */
export function findFreeStaff(input: SlotInput, startsAt: Date): string[] {
  const day = DateTime.fromJSDate(startsAt, { zone: input.timezone }).startOf('day')
  const { first, last } = bookingWindow(input)
  if (day < first || day > last) return []

  for (const slot of offeredSlots(input, day)) {
    if (slot.start !== startsAt.getTime()) continue
    const { start, end } = dayClock(day)
    const load = (staffId: string) => input.bookings
      .filter(b => b.staffId === staffId && b.startsAt.getTime() >= start && b.startsAt.getTime() < end).length
    return slot.freeStaffIds.toSorted((a, b) => load(a) - load(b))
  }
  return []
}
