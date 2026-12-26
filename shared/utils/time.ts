/** Minutes from local midnight -> "HH:mm" (1440 -> "24:00"). */
export function minutesToTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
}

/** "HH:mm" -> minutes from midnight. Returns NaN on malformed input. */
export function timeToMinutes(time: string): number {
  const match = /^([01]\d|2[0-4]):([0-5]\d)$/.exec(time)
  if (!match) return Number.NaN
  const total = Number(match[1]) * 60 + Number(match[2])
  return total > 1440 ? Number.NaN : total
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} hr`, m && `${m} min`].filter(Boolean).join(' ') || '0 min'
}

/** Named zones only. Offsets such as "+01:00" mean opposite things to Luxon and Postgres. */
export function isValidTimezone(tz: string): boolean {
  if (!/^[A-Za-z]/.test(tz)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** Format an ISO instant in a business timezone. */
export function formatInZone(iso: string | Date, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone, ...options }).format(new Date(iso))
}
