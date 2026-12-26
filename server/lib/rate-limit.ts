import { sql } from 'drizzle-orm'
import { getRequestHeader, getRequestIP, setResponseHeader, type H3Event } from 'h3'
import type { Executor } from '../db/client'
import { requestLimits } from '../db/schema'
import { getCloudflareEnv } from './env'
import { AppError } from './errors'
import { sha256 } from './crypto'

/** `cf-connecting-ip` is set by Cloudflare and cannot be spoofed by clients. */
export const clientIp = (event: H3Event) =>
  getRequestHeader(event, 'cf-connecting-ip') ?? getRequestIP(event) ?? 'unknown'

/**
 * Strict, globally consistent limit for unauthenticated writes. Keys are hashed so
 * IPs and emails are not stored.
 */
export async function enforceLimit(db: Executor, name: string, identity: string, max: number, windowSeconds: number) {
  const key = `${name}:${sha256(identity).slice(0, 32)}`
  const resetAt = sql`now() + make_interval(secs => ${windowSeconds})`
  const [row] = await db
    .insert(requestLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: requestLimits.key,
      set: {
        count: sql`CASE WHEN ${requestLimits.resetAt} <= now() THEN 1 ELSE ${requestLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${requestLimits.resetAt} <= now() THEN ${resetAt} ELSE ${requestLimits.resetAt} END`
      }
    })
    .returning({ count: requestLimits.count })
  if (row && row.count > max) throw new AppError('RATE_LIMITED', 'Too many attempts. Please wait a moment and try again.')
}

/** Cheap edge limit for public reads. No-op where the binding is absent (local dev, tests). */
export async function enforceEdgeLimit(event: H3Event, bucket: string) {
  const limiter = getCloudflareEnv(event).PUBLIC_RATE_LIMITER
  if (!limiter) return
  const { success } = await limiter.limit({ key: `${bucket}:${clientIp(event)}` })
  if (success) return
  setResponseHeader(event, 'Retry-After', 60)
  throw new AppError('RATE_LIMITED', 'Too many requests. Please slow down.')
}
