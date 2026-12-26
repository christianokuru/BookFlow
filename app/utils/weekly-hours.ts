import type { DayScheduleDto } from '#shared/types/api'
import { weeklyScheduleInput } from '#shared/schemas/business'
import { WEEKDAYS } from '#shared/utils/constants'

/** A weekday in the editor. Closed days keep their hours so reopening one restores them. */
export interface EditorDay extends DayScheduleDto { open: boolean }

const DEFAULT_HOURS = { opensAt: 9 * 60, closesAt: 17 * 60 }

export const toEditorDays = (schedule: DayScheduleDto[]): EditorDay[] => WEEKDAYS.map(({ value }) => {
  const day = schedule.find(d => d.weekday === value)
  return day
    ? { open: true, weekday: value, opensAt: day.opensAt, closesAt: day.closesAt, breaks: day.breaks.map(b => ({ ...b })) }
    : { open: false, weekday: value, ...DEFAULT_HOURS, breaks: [] }
})

export const toSchedule = (days: EditorDay[]): DayScheduleDto[] => days
  .filter(day => day.open)
  .map(({ open: _open, ...day }) => ({ ...day, breaks: [...day.breaks].sort((a, b) => a.startsAt - b.startsAt) }))

/** First problem of each weekday, keyed by weekday. */
export function findProblems(days: EditorDay[]): Record<number, string> {
  const schedule = toSchedule(days)
  const result = weeklyScheduleInput.safeParse({ days: schedule })
  const problems: Record<number, string> = {}
  for (const issue of result.error?.issues ?? []) {
    const weekday = schedule[Number(issue.path[1])]?.weekday
    if (weekday) problems[weekday] ??= issue.message
  }
  return problems
}

/** A break in the middle of the largest free stretch, or null when the day is full. */
export function suggestBreak(day: DayScheduleDto): { startsAt: number, endsAt: number } | null {
  const taken = [...day.breaks].sort((a, b) => a.startsAt - b.startsAt)
  const edges = [day.opensAt, ...taken.flatMap(b => [b.startsAt, b.endsAt]), day.closesAt]
  let best = { from: 0, length: 0 }
  for (let i = 0; i < edges.length; i += 2) {
    const length = edges[i + 1]! - edges[i]!
    if (length > best.length) best = { from: edges[i]!, length }
  }
  if (best.length < 45) return null
  const duration = best.length >= 180 ? 60 : 15
  const startsAt = Math.floor((best.from + (best.length - duration) / 2) / 15) * 15
  return { startsAt, endsAt: startsAt + duration }
}
