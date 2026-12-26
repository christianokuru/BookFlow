import { formatInZone } from '#shared/utils/time'

/**
 * Calendar arithmetic on local dates (`YYYY-MM-DD`) and months (`YYYY-MM`).
 * Plain strings on purpose: the visitor's own timezone can then never shift a day.
 */
const DAY_MS = 86_400_000
const parse = (date: string) => new Date(`${date}T00:00:00Z`)
const format = (date: Date) => date.toISOString().slice(0, 10)

/** Guards dates that come from the URL. */
export const isLocalDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && format(parse(value)) === value

/** The local date of an instant in a timezone. */
export function dateInZone(instant: string | Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(instant))
  const part = (type: string) => parts.find(p => p.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

export const todayInZone = (timeZone: string) => dateInZone(new Date(), timeZone)
export const addDays = (date: string, days: number) => format(new Date(parse(date).getTime() + days * DAY_MS))
export const monthOf = (date: string) => date.slice(0, 7)
export const monthStart = (month: string) => `${month}-01`
export const monthEnd = (month: string) => addDays(monthStart(addMonths(month, 1)), -1)

export function addMonths(month: string, count: number): string {
  const date = parse(monthStart(month))
  date.setUTCMonth(date.getUTCMonth() + count)
  return format(date).slice(0, 7)
}

/** ISO weekday: Monday is 1, Sunday is 7. */
export const weekdayOf = (date: string) => parse(date).getUTCDay() || 7
export const weekStart = (date: string) => addDays(date, 1 - weekdayOf(date))
export const weekDates = (date: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i))

/** Whole weeks (Monday first) covering a month. */
export function monthDates(month: string): string[] {
  const start = weekStart(monthStart(month))
  const end = addDays(weekStart(monthEnd(month)), 6)
  const count = (parse(end).getTime() - parse(start).getTime()) / DAY_MS + 1
  return Array.from({ length: count }, (_, i) => addDays(start, i))
}

/** Formats a local date; no timezone conversion takes place. */
export const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(parse(date))

export const formatTime = (iso: string, timeZone: string) =>
  formatInZone(iso, timeZone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

/** "Wed, 14 Oct" (with the year when it is not the current one). */
export const formatDay = (iso: string, timeZone: string) => formatInZone(iso, timeZone, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  ...(dateInZone(iso, timeZone).slice(0, 4) === todayInZone(timeZone).slice(0, 4) ? {} : { year: 'numeric' })
})
