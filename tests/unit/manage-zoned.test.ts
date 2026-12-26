import { describe, expect, it } from 'vitest'
import { formatLocalDate, zonedToInstant } from '../../app/utils/zoned'

describe('zonedToInstant', () => {
  it.each([
    ['Africa/Lagos', '2026-12-26', '09:30', '2026-12-26T08:30:00.000Z'],
    ['Asia/Kolkata', '2026-03-01', '00:15', '2026-02-28T18:45:00.000Z'],
    ['America/New_York', '2026-07-01', '20:00', '2026-07-02T00:00:00.000Z'],
    // Either side of the clocks going forward (01:00) and back (02:00) in London.
    ['Europe/London', '2026-03-29', '00:30', '2026-03-29T00:30:00.000Z'],
    ['Europe/London', '2026-03-29', '02:30', '2026-03-29T01:30:00.000Z'],
    ['Europe/London', '2026-10-25', '00:30', '2026-10-24T23:30:00.000Z'],
    ['Europe/London', '2026-10-25', '02:30', '2026-10-25T02:30:00.000Z'],
    // And in New York, where the offset is negative.
    ['America/New_York', '2026-03-08', '01:30', '2026-03-08T06:30:00.000Z'],
    ['America/New_York', '2026-03-08', '03:30', '2026-03-08T07:30:00.000Z'],
    ['America/New_York', '2026-11-01', '03:30', '2026-11-01T08:30:00.000Z']
  ])('%s %s %s', (zone, date, time, expected) => {
    expect(zonedToInstant(date, time, zone)).toBe(expected)
  })
})

it('formats a calendar date without shifting it', () => {
  expect(formatLocalDate('2026-01-01')).toBe('Thu, 1 Jan 2026')
})
