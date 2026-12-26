import { describe, expect, it } from 'vitest'
import { resolveRange } from '../../server/modules/analytics/range'

const LAGOS = 'Africa/Lagos'
/** 00:30 on 11 March in Lagos, still 10 March in UTC. */
const now = new Date('2026-03-10T23:30:00Z')
const iso = (date: Date) => date.toISOString()

describe('resolveRange', () => {
  it('uses the business day, not the UTC day', () => {
    const range = resolveRange({ range: 'today' }, LAGOS, now)
    expect(range).toMatchObject({ from: '2026-03-11', to: '2026-03-11', dates: ['2026-03-11'] })
    expect([range.previousStart, range.start, range.end].map(iso)).toEqual([
      '2026-03-09T23:00:00.000Z', '2026-03-10T23:00:00.000Z', '2026-03-11T23:00:00.000Z'
    ])
    expect(resolveRange({ range: 'today' }, 'UTC', now).from).toBe('2026-03-10')
  })
  it.each([
    ['last_7_days', '2026-03-05', 7, '2026-02-25T23:00:00.000Z'],
    ['last_30_days', '2026-02-10', 30, '2026-01-10T23:00:00.000Z'],
    ['this_month', '2026-03-01', 11, '2026-02-17T23:00:00.000Z']
  ] as const)('%s ends today and is compared with the preceding equal period', (preset, from, days, previousStart) => {
    const range = resolveRange({ range: preset }, LAGOS, now)
    expect(range).toMatchObject({ from, to: '2026-03-11' })
    expect(range.dates).toHaveLength(days)
    expect(iso(range.previousStart)).toBe(previousStart)
  })
  it('covers custom dates inclusively, across a leap day', () => {
    const range = resolveRange({ range: 'custom', from: '2028-02-28', to: '2028-03-01' }, LAGOS, now)
    expect(range.dates).toEqual(['2028-02-28', '2028-02-29', '2028-03-01'])
    expect(iso(range.end)).toBe('2028-03-01T23:00:00.000Z')
  })
  it('keeps whole local days across daylight saving changes', () => {
    // London moves from UTC+0 to UTC+1 on 29 March 2026: that day has 23 hours.
    const range = resolveRange({ range: 'custom', from: '2026-03-28', to: '2026-03-30' }, 'Europe/London', now)
    expect(range.dates).toEqual(['2026-03-28', '2026-03-29', '2026-03-30'])
    expect([range.previousStart, range.start, range.end].map(iso)).toEqual([
      '2026-03-25T00:00:00.000Z', '2026-03-28T00:00:00.000Z', '2026-03-30T23:00:00.000Z'
    ])
  })
})
