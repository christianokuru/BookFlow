import type { EmailAttachment } from '../resend'

export interface CalendarEvent {
  uid: string
  /** Increases with every change so calendars replace the earlier version of the same event. */
  sequence: number
  stamp: Date
  startsAt: Date
  endsAt: Date
  summary: string
  description: string
  location: string | null
}

const utc = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '')

const escapeText = (value: string) => value
  .replace(/\\/g, '\\\\')
  .replace(/[;,]/g, char => `\\${char}`)
  .replace(/\r\n|\r|\n/g, '\\n')

/** RFC 5545: lines are at most 75 octets; continuation lines start with a space. */
function fold(line: string): string {
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = Buffer.byteLength(char)
    if (size + bytes > 75) {
      parts.push(current)
      current = ' '
      size = 1
    }
    current += char
    size += bytes
  }
  return [...parts, current].join('\r\n')
}

export function buildCalendar(event: CalendarEvent): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BookFlow//Bookings//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.uid}`,
    `SEQUENCE:${event.sequence}`,
    `DTSTAMP:${utc(event.stamp)}`,
    `DTSTART:${utc(event.startsAt)}`,
    `DTEND:${utc(event.endsAt)}`,
    `SUMMARY:${escapeText(event.summary)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    ...(event.location ? [`LOCATION:${escapeText(event.location)}`] : []),
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR'
  ].map(line => `${fold(line)}\r\n`).join('')
}

export const calendarAttachment = (event: CalendarEvent): EmailAttachment => ({
  filename: 'booking.ics',
  contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
  content: Buffer.from(buildCalendar(event)).toString('base64')
})
