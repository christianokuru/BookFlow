export type ErrorCode =
  | 'BAD_REQUEST' | 'VALIDATION_FAILED' | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'CONFLICT'
  | 'SLOT_UNAVAILABLE' | 'INVALID_TRANSITION' | 'PLAN_LIMIT_REACHED' | 'BOOKING_CLOSED' | 'CHANGE_WINDOW_PASSED'
  | 'RATE_LIMITED' | 'PAYLOAD_TOO_LARGE' | 'GATEWAY_UNAVAILABLE' | 'INTERNAL'

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  SLOT_UNAVAILABLE: 409,
  INVALID_TRANSITION: 409,
  PLAN_LIMIT_REACHED: 402,
  BOOKING_CLOSED: 409,
  CHANGE_WINDOW_PASSED: 409,
  RATE_LIMITED: 429,
  PAYLOAD_TOO_LARGE: 413,
  GATEWAY_UNAVAILABLE: 502,
  INTERNAL: 500
}

/** An error whose message is safe to show to the caller. Anything else becomes a generic 500. */
export class AppError extends Error {
  readonly status: number
  constructor(readonly code: ErrorCode, message: string, readonly fields?: Record<string, string>) {
    super(message)
    this.name = 'AppError'
    this.status = STATUS[code]
  }
}

export const notFound = (what = 'Resource') => new AppError('NOT_FOUND', `${what} not found.`)

interface PgError { code: string, message: string, constraint?: string }

/** Finds the Postgres error inside Drizzle's wrapper. */
export function getPgError(error: unknown): PgError | null {
  for (let current = error, depth = 0; current && depth < 5; depth++) {
    const candidate = current as { code?: unknown, constraint?: string, cause?: unknown }
    if (typeof candidate.code === 'string' && /^[0-9A-Z]{5}$/.test(candidate.code)) return candidate as PgError
    current = candidate.cause
  }
  return null
}

export function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error
  const pg = getPgError(error)
  if (!pg) return null
  if (pg.constraint === 'bookings_no_overlap') {
    return new AppError('SLOT_UNAVAILABLE', 'That time has just been taken. Please choose another.')
  }
  if (pg.constraint === 'businesses_slug_unique') {
    return new AppError('CONFLICT', 'That booking link is already taken.', { slug: 'Already taken' })
  }
  if (pg.code === '23505') return new AppError('CONFLICT', 'This already exists.')
  // Values Postgres cannot store: NUL characters, impossible dates, out-of-range numbers.
  if (['22021', '22007', '22008', '22003'].includes(pg.code)) return new AppError('VALIDATION_FAILED', 'That contains a value we cannot accept.')
  // Serialization failure / deadlock: safe for the client to retry.
  if (pg.code === '40001' || pg.code === '40P01') return new AppError('CONFLICT', 'Please try again.')
  return null
}

/** For logs. Drizzle puts query parameters (names, emails, phones) in its messages, so only the database's own summary is kept. */
export function describeError(error: unknown): string {
  const pg = getPgError(error)
  if (pg) return `postgres ${pg.code}${pg.constraint ? ` (${pg.constraint})` : ''}: ${pg.message}`
  const { query, cause } = (error ?? {}) as { query?: unknown, cause?: unknown }
  if (query !== undefined) return `query failed: ${cause instanceof Error ? cause.message : 'unknown cause'}`
  return error instanceof Error ? error.stack ?? error.message : String(error)
}
