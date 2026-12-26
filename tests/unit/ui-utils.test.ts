import { describe, expect, it } from 'vitest'
import { addDays, addMonths, dateInZone, isLocalDate, monthDates, monthEnd, weekDates, weekdayOf } from '../../app/utils/calendar'
import { monotonePath, niceTicks } from '../../app/utils/chart'
import { whatsappUrl } from '../../app/utils/contact'
import { safeRedirect } from '../../app/utils/safe-redirect'
import { slugify } from '../../app/utils/slugify'

describe('safeRedirect', () => {
  it.each(['/dashboard', '/invite/abc?x=1#top', '/dashboard/bookings?status=pending'])('keeps the internal path %s', (path) => {
    expect(safeRedirect(path)).toBe(path)
  })

  it.each([
    '//evil.com', '/\\evil.com', '\\\\evil.com', '/\t/evil.com', '/\n/evil.com', '/.//evil.com', '/x/..//evil.com',
    'https://evil.com', 'javascript:alert(1)', 'evil.com', '', undefined, null, ['/dashboard', '//evil.com']
  ])('rejects %j', (value) => {
    expect(safeRedirect(value, '/fallback')).toBe('/fallback')
  })
})

describe('calendar dates', () => {
  it('uses the business timezone, not UTC, to decide the day', () => {
    expect(dateInZone('2026-12-31T23:30:00Z', 'Africa/Lagos')).toBe('2027-01-01')
    expect(dateInZone('2026-12-31T23:30:00Z', 'America/New_York')).toBe('2026-12-31')
  })

  it('crosses month, year and leap-day boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
  })

  it('starts weeks on Monday', () => {
    expect(weekdayOf('2026-12-27')).toBe(7)
    expect(weekDates('2026-12-27')).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'])
  })

  it('covers a month with whole weeks', () => {
    const dates = monthDates('2026-12')
    expect(dates[0]).toBe('2026-11-30')
    expect(dates.at(-1)).toBe('2027-01-03')
    expect(dates).toHaveLength(35)
  })

  it('rejects dates from the URL that do not exist', () => {
    expect(isLocalDate('2026-02-28')).toBe(true)
    for (const value of ['2026-02-31', '2026-13-01', '2026-2-1', 'today', undefined, ['2026-02-28']]) expect(isLocalDate(value)).toBe(false)
  })
})

describe('chart scales', () => {
  it('uses whole, round steps and always includes zero', () => {
    expect(niceTicks([1, 2, 3])).toEqual([0, 1, 2, 3])
    expect(niceTicks([16, 17])).toEqual([0, 5, 10, 15, 20])
    expect(niceTicks([0, 0])).toEqual([0, 1])
    expect(niceTicks([])).toEqual([0, 1])
  })

  it('covers negative values such as a day with more refunds than payments', () => {
    const ticks = niceTicks([-300, 900])
    expect(ticks[0]).toBeLessThanOrEqual(-300)
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(900)
    expect(ticks).toContain(0)
  })

  it('draws nothing without points and a move for a single one', () => {
    expect(monotonePath([])).toBe('')
    expect(monotonePath([{ x: 5, y: 7 }])).toBe('M5,7')
  })

  it('stays flat between equal values', () => {
    expect(monotonePath([{ x: 0, y: 4 }, { x: 3, y: 4 }, { x: 6, y: 4 }])).toBe('M0,4C1,4 2,4 3,4C4,4 5,4 6,4')
  })
})

describe('whatsappUrl', () => {
  it('turns local numbers into international ones', () => {
    expect(whatsappUrl('0803 123 4567', 'NGN')).toBe('https://wa.me/2348031234567')
    expect(whatsappUrl('+44 7700 900123', 'NGN')).toBe('https://wa.me/447700900123')
    expect(whatsappUrl('00447700900123', 'NGN', 'Hi there')).toBe('https://wa.me/447700900123?text=Hi%20there')
  })

  it('gives up when the country is unknown', () => {
    expect(whatsappUrl('0612 345 678', 'EUR')).toBeNull()
  })
})

describe('slugify', () => {
  it('suggests a valid booking link', () => {
    expect(slugify('Ada’s Beauty & Bar')).toBe('adas-beauty-bar')
    expect(slugify('  Café Ìbàdàn!! ')).toBe('cafe-ibadan')
    expect(slugify('💈')).toBe('')
  })
})
