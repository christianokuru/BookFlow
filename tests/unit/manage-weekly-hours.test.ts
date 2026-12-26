import { describe, expect, it } from 'vitest'
import { findProblems, suggestBreak, toEditorDays, toSchedule } from '../../app/utils/weekly-hours'

const NINE = 9 * 60
const FIVE = 17 * 60
const LUNCH = { startsAt: 12 * 60, endsAt: 13 * 60 }

describe('weekly hours editor', () => {
  it('round-trips a schedule and leaves missing weekdays closed', () => {
    const schedule = [{ weekday: 2, opensAt: NINE, closesAt: FIVE, breaks: [LUNCH] }]
    const days = toEditorDays(schedule)
    expect(days).toHaveLength(7)
    expect(days.filter(day => day.open).map(day => day.weekday)).toEqual([2])
    expect(toSchedule(days)).toEqual(schedule)
  })

  it('does not share breaks with the loaded schedule, so discarding works', () => {
    const schedule = [{ weekday: 1, opensAt: NINE, closesAt: FIVE, breaks: [LUNCH] }]
    toEditorDays(schedule)[0]!.breaks[0]!.startsAt = 0
    expect(schedule[0]!.breaks[0]!.startsAt).toBe(LUNCH.startsAt)
  })

  it('reports problems against the right weekday when earlier days are closed', () => {
    const days = toEditorDays([
      { weekday: 3, opensAt: FIVE, closesAt: NINE, breaks: [] },
      { weekday: 5, opensAt: NINE, closesAt: FIVE, breaks: [{ startsAt: 60, endsAt: 120 }] },
      { weekday: 6, opensAt: NINE, closesAt: FIVE, breaks: [LUNCH] }
    ])
    expect(Object.keys(findProblems(days))).toEqual(['3', '5'])
  })

  it('ignores problems on closed days', () => {
    const days = toEditorDays([{ weekday: 1, opensAt: FIVE, closesAt: NINE, breaks: [] }])
    days[0]!.open = false
    expect(findProblems(days)).toEqual({})
  })

  it.each([
    ['an open day', { opensAt: NINE, closesAt: FIVE, breaks: [] }],
    ['a day with lunch', { opensAt: NINE, closesAt: FIVE, breaks: [LUNCH] }],
    ['a short day', { opensAt: NINE, closesAt: NINE + 45, breaks: [] }]
  ])('suggests a break that is valid on %s', (_name, hours) => {
    const suggestion = suggestBreak({ weekday: 1, ...hours })!
    const days = toEditorDays([{ weekday: 1, ...hours, breaks: [...hours.breaks, suggestion] }])
    expect(findProblems(days)).toEqual({})
  })

  it('suggests nothing when there is no room', () => {
    expect(suggestBreak({ weekday: 1, opensAt: NINE, closesAt: NINE + 30, breaks: [] })).toBeNull()
  })
})
