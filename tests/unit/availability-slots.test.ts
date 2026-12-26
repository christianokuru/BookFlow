import { DateTime } from 'luxon'
import { describe, expect, it } from 'vitest'
import { findFreeStaff, generateAvailability, type SlotInput } from '../../server/modules/availability/slots'

const LAGOS = 'Africa/Lagos'
// 2030-01-07 is a Monday.
const MONDAY = '2030-01-07'
const SUNDAY = '2030-01-06'

const at = (local: string, zone = LAGOS) => DateTime.fromISO(local, { zone }).toJSDate()

function input(overrides: Partial<SlotInput> = {}): SlotInput {
  return {
    hours: [1, 2, 3, 4, 5, 6].map(weekday => ({ weekday, startsAt: 540, endsAt: 720 })),
    breaks: [],
    exceptions: [],
    staffIds: ['ada'],
    blocks: [],
    bookings: [],
    timezone: LAGOS,
    durationMinutes: 60,
    bufferMinutes: 0,
    slotIntervalMinutes: 30,
    minNoticeMinutes: 0,
    maxAdvanceDays: 60,
    now: at('2030-01-06T08:00'),
    ...overrides
  }
}

/** Local start times offered on one date. */
function times(overrides: Partial<SlotInput> = {}, date = MONDAY) {
  const data = input(overrides)
  return generateAvailability(data, date, date)
    .flatMap(day => day.slots.map(s => DateTime.fromISO(s.startsAt, { zone: data.timezone }).toFormat('HH:mm')))
}

const booking = (from: string, to: string, staffId = 'ada') => ({ staffId, startsAt: at(`${MONDAY}T${from}`), busyUntil: at(`${MONDAY}T${to}`) })

describe('opening hours', () => {
  it('offers starts at the interval that finish by closing time', () => {
    expect(times()).toEqual(['09:00', '09:30', '10:00', '10:30', '11:00'])
    expect(times({ durationMinutes: 180 })).toEqual(['09:00'])
    expect(times({ durationMinutes: 181 })).toEqual([])
  })

  it('returns instants in UTC with the end of the service', () => {
    const [day] = generateAvailability(input(), MONDAY, MONDAY)
    expect(day!.slots[0]).toEqual({ startsAt: '2030-01-07T08:00:00.000Z', endsAt: '2030-01-07T09:00:00.000Z' })
  })

  it('has no slots on a weekday without hours but still lists the day', () => {
    expect(generateAvailability(input(), SUNDAY, MONDAY).map(d => [d.date, d.slots.length])).toEqual([[SUNDAY, 0], [MONDAY, 5]])
  })

  it('supports hours that end at midnight', () => {
    expect(times({ hours: [{ weekday: 1, startsAt: 1320, endsAt: 1440 }] })).toEqual(['22:00', '22:30', '23:00'])
  })

  it('lets a full-day service fill an all-day schedule', () => {
    expect(times({ hours: [{ weekday: 1, startsAt: 0, endsAt: 1440 }], durationMinutes: 1440 })).toEqual(['00:00'])
  })
})

describe('breaks and exceptions', () => {
  const breaks = [{ weekday: 1, startsAt: 600, endsAt: 630 }]

  it('keeps services out of breaks but allows touching them', () => {
    expect(times({ breaks })).toEqual(['09:00', '10:30', '11:00'])
  })

  it('ignores breaks of other weekdays', () => {
    expect(times({ breaks: [{ weekday: 2, startsAt: 600, endsAt: 630 }] })).toHaveLength(5)
  })

  it('closes on a closed exception', () => {
    expect(times({ exceptions: [{ date: MONDAY, kind: 'closed', opensAt: null, closesAt: null }] })).toEqual([])
  })

  it('replaces weekly hours with custom hours and still applies the weekly breaks', () => {
    const exceptions = [{ date: MONDAY, kind: 'custom_hours' as const, opensAt: 570, closesAt: 750 }]
    expect(times({ exceptions })).toEqual(['09:30', '10:00', '10:30', '11:00', '11:30'])
    expect(times({ exceptions, breaks })).toEqual(['10:30', '11:00', '11:30'])
  })

  it('can open a day that is normally closed', () => {
    expect(times({ exceptions: [{ date: SUNDAY, kind: 'custom_hours', opensAt: 600, closesAt: 660 }] }, SUNDAY)).toEqual(['10:00'])
  })
})

describe('buffers', () => {
  it('may run past closing time and into a break', () => {
    expect(times({ bufferMinutes: 60 })).toContain('11:00')
    expect(times({ bufferMinutes: 30, breaks: [{ weekday: 1, startsAt: 600, endsAt: 630 }] })).toContain('09:00')
  })

  it('must not overlap the next booking', () => {
    expect(times({ bufferMinutes: 15, bookings: [booking('10:30', '12:00')] })).toEqual(['09:00'])
    expect(times({ bufferMinutes: 30, bookings: [booking('10:30', '12:00')] })).toEqual(['09:00'])
    expect(times({ bufferMinutes: 31, bookings: [booking('10:30', '12:00')] })).toEqual([])
  })

  it('counts a booking past midnight that the buffer would reach', () => {
    const late = { hours: [{ weekday: 1, startsAt: 1380, endsAt: 1440 }], bufferMinutes: 60 }
    expect(times(late)).toEqual(['23:00'])
    const next = { staffId: 'ada', startsAt: at('2030-01-08T00:30'), busyUntil: at('2030-01-08T01:00') }
    expect(times({ ...late, bookings: [next] })).toEqual([])
  })
})

describe('bookings, blocked periods and staff', () => {
  it('treats busy ranges as half-open', () => {
    expect(times({ bookings: [booking('10:00', '11:00')] })).toEqual(['09:00', '11:00'])
  })

  it('offers a slot while any staff member is free', () => {
    const staffIds = ['ada', 'bola']
    expect(times({ staffIds, bookings: [booking('09:00', '12:00')] })).toHaveLength(5)
    expect(times({ staffIds, bookings: [booking('09:00', '12:00'), booking('09:00', '10:00', 'bola')] })).toEqual(['10:00', '10:30', '11:00'])
  })

  it('blocks everyone with a business-wide period and one person with their own', () => {
    const staffIds = ['ada', 'bola']
    const range = { startsAt: at(`${MONDAY}T09:00`), endsAt: at(`${MONDAY}T11:00`) }
    expect(times({ staffIds, blocks: [{ staffId: null, ...range }] })).toEqual(['11:00'])
    expect(times({ staffIds, blocks: [{ staffId: 'ada', ...range }] })).toHaveLength(5)
    expect(times({ blocks: [{ staffId: 'ada', ...range }] })).toEqual(['11:00'])
  })

  it('has no slots without staff', () => {
    expect(times({ staffIds: [] })).toEqual([])
  })
})

describe('booking window', () => {
  it('applies minimum notice and never offers the past', () => {
    expect(times({ now: at(`${MONDAY}T09:10`) })).toEqual(['09:30', '10:00', '10:30', '11:00'])
    expect(times({ now: at(`${MONDAY}T09:10`), minNoticeMinutes: 60 })).toEqual(['10:30', '11:00'])
    expect(times({ now: at(`${MONDAY}T09:30`), minNoticeMinutes: 60 })).toEqual(['10:30', '11:00'])
  })

  it('clamps the range to today and the furthest bookable day', () => {
    const days = generateAvailability(input({ maxAdvanceDays: 2 }), '2030-01-01', '2030-01-31').map(d => d.date)
    expect(days).toEqual(['2030-01-06', '2030-01-07', '2030-01-08'])
    expect(generateAvailability(input({ maxAdvanceDays: 2 }), '2030-02-01', '2030-02-02')).toEqual([])
  })

  it('uses the local date of the business for today', () => {
    // 23:30 UTC on the 6th is already the 7th in Lagos.
    expect(generateAvailability(input({ now: new Date('2030-01-06T23:30:00Z') }), SUNDAY, MONDAY).map(d => d.date)).toEqual([MONDAY])
  })
})

describe('daylight saving time', () => {
  const allDay = { hours: [{ weekday: 7, startsAt: 0, endsAt: 1440 }] }

  it('skips local times that do not exist when clocks go forward', () => {
    // London, 31 March 2030: 01:00 -> 02:00.
    const zone = { ...allDay, timezone: 'Europe/London', now: new Date('2030-03-30T12:00:00Z') }
    const offered = times(zone, '2030-03-31')
    expect(offered.slice(0, 5)).toEqual(['00:00', '00:30', '02:00', '02:30', '03:00'])
    expect(offered.at(-1)).toBe('23:00')
    const instants = generateAvailability(input(zone), '2030-03-31', '2030-03-31')[0]!.slots.map(s => s.startsAt)
    expect(new Set(instants).size).toBe(instants.length)
    expect(instants).toEqual(instants.toSorted())
  })

  it('offers each local time once when clocks go back', () => {
    // London, 27 October 2030: 02:00 -> 01:00.
    const zone = { ...allDay, timezone: 'Europe/London', now: new Date('2030-10-26T12:00:00Z') }
    const offered = times(zone, '2030-10-27')
    expect(offered).toHaveLength(47)
    expect(new Set(offered).size).toBe(47)
  })

  it('measures services in real time across the change', () => {
    // Open 00:00-03:00 local, which is only two hours long on this day.
    const zone = { hours: [{ weekday: 7, startsAt: 0, endsAt: 180 }], timezone: 'Europe/London', now: new Date('2030-03-30T12:00:00Z') }
    expect(times({ ...zone, durationMinutes: 120 }, '2030-03-31')).toEqual(['00:00'])
    expect(times({ ...zone, durationMinutes: 150 }, '2030-03-31')).toEqual([])
  })

  it('handles zones that change at midnight', () => {
    // Cairo, 26 April 2030: 00:00 -> 01:00.
    const zone = { hours: [{ weekday: 5, startsAt: 0, endsAt: 180 }], timezone: 'Africa/Cairo', now: new Date('2030-04-25T12:00:00Z') }
    expect(times(zone, '2030-04-26')).toEqual(['01:00', '01:30', '02:00'])
  })
})

describe('findFreeStaff', () => {
  const staffIds = ['ada', 'bola', 'chi']

  it('puts the staff member with the fewest bookings that day first', () => {
    const bookings = [
      booking('09:00', '10:00', 'ada'), booking('10:00', '10:30', 'ada'), booking('09:00', '09:30', 'bola'),
      // Yesterday's work does not count.
      { staffId: 'chi', startsAt: at('2030-01-06T23:00'), busyUntil: at(`${MONDAY}T00:30`) }
    ]
    expect(findFreeStaff(input({ staffIds, bookings }), at(`${MONDAY}T11:00`))).toEqual(['chi', 'bola', 'ada'])
  })

  it('keeps display order on a tie and leaves out busy staff', () => {
    expect(findFreeStaff(input({ staffIds, bookings: [booking('11:00', '12:00', 'bola')] }), at(`${MONDAY}T11:00`))).toEqual(['ada', 'chi'])
  })

  it('rejects instants that are not offered slots', () => {
    const data = input({ staffIds, maxAdvanceDays: 7 })
    expect(findFreeStaff(data, at(`${MONDAY}T09:10`))).toEqual([])
    expect(findFreeStaff(data, at(`${MONDAY}T11:30`))).toEqual([])
    expect(findFreeStaff(data, at('2030-01-05T09:00'))).toEqual([])
    expect(findFreeStaff(data, at('2030-01-14T09:00'))).toEqual([])
    expect(findFreeStaff(data, at('2030-01-12T09:00'))).toEqual(staffIds)
  })
})
