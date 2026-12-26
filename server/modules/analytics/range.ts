import { DateTime } from 'luxon'
import type { z } from 'zod'
import type { analyticsQuery } from '../../../shared/schemas/payment'

export type AnalyticsQuery = z.output<typeof analyticsQuery>

export interface AnalyticsRange {
  /** Local dates, inclusive. */
  from: string
  to: string
  /** Every local date in the range, in order. */
  dates: string[]
  /** Instants: the range is [start, end) and the comparison period is [previousStart, start). */
  previousStart: Date
  start: Date
  end: Date
}

/**
 * Turns a preset into local days in the business timezone. Rolling presets and `this_month` end
 * today, so the preceding period of equal length is a fair comparison.
 */
export function resolveRange(query: AnalyticsQuery, timezone: string, now: Date): AnalyticsRange {
  const today = DateTime.fromJSDate(now, { zone: timezone }).startOf('day')
  const [first, last] = bounds(query, today)
  const days = Math.round(last.diff(first, 'days').days) + 1
  return {
    from: first.toISODate()!,
    to: last.toISODate()!,
    dates: Array.from({ length: days }, (_, i) => first.plus({ days: i }).toISODate()!),
    previousStart: first.minus({ days }).startOf('day').toJSDate(),
    start: first.toJSDate(),
    end: last.plus({ days: 1 }).startOf('day').toJSDate()
  }
}

function bounds(query: AnalyticsQuery, today: DateTime): [DateTime, DateTime] {
  switch (query.range) {
    case 'today': return [today, today]
    case 'last_7_days': return [today.minus({ days: 6 }), today]
    case 'last_30_days': return [today.minus({ days: 29 }), today]
    case 'this_month': return [today.startOf('month'), today]
    case 'custom': {
      const day = (date: string | undefined) => DateTime.fromISO(date!, { zone: today.zone })
      return [day(query.from), day(query.to)]
    }
  }
}
