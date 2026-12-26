import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import type { H3Event } from 'h3'
import * as schema from '../db/schema'
import { sendAuthEmail } from '../modules/notifications/auth-email'
import type { AppContext } from './context'

const HOUR = 60 * 60

/**
 * One instance per request because the database socket is per request on Workers.
 * Construction is cheap: no I/O happens until a method is called.
 */
export function createAuth(ctx: AppContext) {
  const { env, db } = ctx
  return betterAuth({
    appName: 'BookFlow',
    baseURL: env.appUrl,
    basePath: '/api/auth',
    secret: env.authSecret,
    trustedOrigins: [env.appUrl],
    database: drizzleAdapter(db, { provider: 'pg', schema: { ...schema, rateLimit: schema.rateLimit }, transaction: true }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: HOUR,
      // A reset means the old password may be compromised: sign out everywhere.
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        ctx.defer(() => sendAuthEmail(ctx, { template: 'reset_password', to: user.email, name: user.name, url }))
      }
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
      expiresIn: 24 * HOUR,
      sendVerificationEmail: async ({ user, url }) => {
        ctx.defer(() => sendAuthEmail(ctx, { template: 'verify_email', to: user.email, name: user.name, url }))
      }
    },
    hooks: { before: validateProfile },
    databaseHooks: {
      user: {
        create: { before: async user => ({ data: { ...user, ...cleanProfile(user) } }) },
        update: { before: async user => ({ data: { ...user, ...cleanProfile(user) } }) }
      }
    },
    session: {
      expiresIn: 7 * 24 * HOUR,
      updateAge: 24 * HOUR,
      // No cookie cache: revoked sessions must stop working immediately.
      cookieCache: { enabled: false }
    },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: HOUR, max: 10 },
        '/request-password-reset': { window: HOUR, max: 5 },
        '/reset-password': { window: HOUR, max: 10 },
        '/send-verification-email': { window: HOUR, max: 5 },
        '/get-session': false
      }
    },
    advanced: {
      cookiePrefix: 'bookflow',
      useSecureCookies: env.appUrl.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] }
    },
    logger: { level: 'error' },
    telemetry: { enabled: false }
  })
}

const cleanName = (name: unknown) => typeof name === 'string' ? name.replace(/\p{Cc}/gu, ' ').trim() : undefined

/**
 * Better Auth stores any name and image it is given; both end up in emails and on other people's
 * screens. Checked before the address is looked up, so the answer never reveals whether it exists.
 */
const validateProfile = createAuthMiddleware(async (c) => {
  if (c.path !== '/sign-up/email' && c.path !== '/update-user') return
  const { name } = (c.body ?? {}) as { name?: unknown }
  if (name === undefined && c.path === '/update-user') return
  const cleaned = cleanName(name)
  if (!cleaned || cleaned.length > 100) throw new APIError('BAD_REQUEST', { message: 'Enter a name of up to 100 characters.' })
})

const cleanProfile = (user: { name?: unknown }) => {
  const name = cleanName(user.name)
  return { ...(name && { name }), image: null }
}

type Auth = ReturnType<typeof createAuth>
export type AuthSession = Auth['$Infer']['Session']
export type SessionUser = AuthSession['user']

export const getSession = (event: H3Event, ctx: AppContext): Promise<AuthSession | null> =>
  createAuth(ctx).api.getSession({ headers: event.headers })
