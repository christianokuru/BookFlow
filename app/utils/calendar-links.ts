export interface CalendarEvent {
  uid: string
  title: string
  description: string
  location: string
  startsAt: string
  endsAt: string
}

/** 2026-01-05T09:00:00.000Z -> 20260105T090000Z */
const compactInstant = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '')

const escapeText = (text: string) =>
  text.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&')

/** RFC 5545 limits lines to 75 octets; longer ones continue after CRLF + space. */
function foldLine(line: string): string {
  const encoder = new TextEncoder()
  let output = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    if (size + bytes > 74) {
      output += '\r\n '
      size = 1
    }
    output += char
    size += bytes
  }
  return output
}

export function buildIcs(event: CalendarEvent, now = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BookFlow//Bookings//EN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeText(event.uid)}`,
    `DTSTAMP:${compactInstant(now.toISOString())}`,
    `DTSTART:${compactInstant(event.startsAt)}`,
    `DTEND:${compactInstant(event.endsAt)}`,
    `SUMMARY:${escapeText(event.title)}`,
    `DESCRIPTION:${escapeText(event.description)}`,
    `LOCATION:${escapeText(event.location)}`,
    'END:VEVENT',
    'END:VCALENDAR',
    ''
  ].map(foldLine).join('\r\n')
}

export function googleCalendarUrl(event: CalendarEvent): string {
  const query = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${compactInstant(event.startsAt)}/${compactInstant(event.endsAt)}`,
    details: event.description,
    location: event.location
  })
  return `https://calendar.google.com/calendar/render?${query}`
}
