import type { H3Event } from 'h3'

export interface AppEnv {
  databaseUrl: string
  appUrl: string
  authSecret: string
  bookingLinkSecret: string
  resendApiKey?: string
  resendBaseUrl: string
  resendWebhookSecret?: string
  emailFrom: string
  /** Without it there is no online checkout and payments are recorded by hand. */
  paystackSecretKey?: string
  paystackWebhookSecret?: string
  paystackBaseUrl: string
  /** Without it people sign in with email and password only. */
  google?: { clientId: string, clientSecret: string }
  /** Who runs BookFlow: may review verifications. Nobody when empty, and then none are sold. */
  operatorEmails: string[]
  isDev: boolean
}

export interface CloudflareEnv {
  HYPERDRIVE?: { connectionString: string }
  PUBLIC_RATE_LIMITER?: { limit: (options: { key: string }) => Promise<{ success: boolean }> }
  [key: string]: unknown
}

const DEV_SECRET = 'development-only-secret-do-not-use-in-production'

export function resolveEnv(bindings: CloudflareEnv = {}): AppEnv {
  const read = (key: string): string | undefined => {
    const value = bindings[key] ?? process.env[key]
    return typeof value === 'string' && value ? value : undefined
  }
  const isDev = import.meta.dev === true || process.env.NODE_ENV === 'test'
  const required = (key: string, devFallback?: string) => {
    const value = read(key) ?? (isDev ? devFallback : undefined)
    if (!value) throw new Error(`Missing required configuration: ${key}`)
    return value
  }
  const databaseUrl = bindings.HYPERDRIVE?.connectionString ?? read('DATABASE_URL')
  if (!databaseUrl) throw new Error('Missing required configuration: HYPERDRIVE binding or DATABASE_URL')

  const [clientId, clientSecret] = [read('GOOGLE_CLIENT_ID'), read('GOOGLE_CLIENT_SECRET')]

  return {
    databaseUrl,
    appUrl: required('APP_URL', 'http://localhost:3000').replace(/\/$/, ''),
    authSecret: required('BETTER_AUTH_SECRET', DEV_SECRET),
    bookingLinkSecret: required('BOOKING_LINK_SECRET', DEV_SECRET),
    resendApiKey: read('RESEND_API_KEY'),
    resendBaseUrl: read('RESEND_BASE_URL') ?? 'https://api.resend.com',
    resendWebhookSecret: read('RESEND_WEBHOOK_SECRET'),
    emailFrom: required('EMAIL_FROM', 'BookFlow <bookings@localhost>'),
    paystackSecretKey: read('PAYSTACK_SECRET_KEY'),
    paystackWebhookSecret: read('PAYSTACK_WEBHOOK_SECRET'),
    paystackBaseUrl: read('PAYSTACK_BASE_URL') ?? 'https://api.paystack.co',
    google: clientId && clientSecret ? { clientId, clientSecret } : undefined,
    operatorEmails: (read('OPERATOR_EMAILS') ?? '').toLowerCase().split(',').map(email => email.trim()).filter(Boolean),
    isDev
  }
}

export const getCloudflareEnv = (event: H3Event): CloudflareEnv =>
  (event.context.cloudflare?.env as CloudflareEnv | undefined)
  // Set by the Nitro Cloudflare preset; covers nested calls that lose the event context.
  ?? (globalThis as { __env__?: CloudflareEnv }).__env__
  ?? {}
