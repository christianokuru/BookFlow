import { createError, defineEventHandler, getRequestHeader, setResponseHeaders } from 'h3'
import { getCloudflareEnv } from '../lib/env'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
/** Server-to-server callbacks: authenticated by signature, sent without an Origin. */
const WEBHOOK_PREFIX = '/api/webhooks/'

export default defineEventHandler((event) => {
  setResponseHeaders(event, {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    ...(import.meta.dev ? {} : { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' })
  })
  if (!event.path.startsWith('/api/')) return

  setResponseHeaders(event, { 'Cache-Control': 'no-store' })

  // CSRF: SameSite=Lax cookies plus a strict Origin check on every state-changing call.
  // No CORS headers are ever sent, so other origins cannot read responses either.
  if (SAFE_METHODS.has(event.method) || event.path.startsWith(WEBHOOK_PREFIX)) return
  const appUrl = (getCloudflareEnv(event).APP_URL as string | undefined) ?? process.env.APP_URL
  const allowed = appUrl ? new URL(appUrl).origin : null
  const origin = getRequestHeader(event, 'origin')
  const devOk = import.meta.dev && origin && new URL(origin).hostname === 'localhost'
  if (!origin || (origin !== allowed && !devOk)) {
    throw createError({ statusCode: 403, message: 'Cross-origin request blocked.', data: { code: 'FORBIDDEN', message: 'Cross-origin request blocked.' } })
  }
})
