import { createHmac, randomInt, randomUUID } from 'node:crypto'
import { createApp, createRouter, defineEventHandler, toWebHandler, toWebRequest, type EventHandler, type RouterMethod } from 'h3'
import { afterAll } from 'vitest'
import { session, user } from '../../server/db/schema'
import { releaseAppContext } from '../../server/lib/context'
import securityMiddleware from '../../server/middleware/security'
import { startFakeResend, type SentEmail } from '../e2e/harness/resend'
import { createTestContext } from './context'

export const APP_URL = 'http://localhost:3000'
const AUTH_SECRET = 'security-test-auth-secret-0123456789'

/** `server/api/businesses/[businessId]/media.post.ts` -> `POST /api/businesses/:businessId/media` */
function toRoute(file: string) {
  const [, path, method] = /server(\/.+?)(?:\.(get|post|put|patch|delete))?\.ts$/.exec(file)!
  return {
    method: method as RouterMethod | undefined,
    path: path!.replace(/\/index$/, '').replace(/^\/routes/, '').replace(/\[\.\.\.\w+\]/, '**').replace(/\[(\w+)\]/g, ':$1')
  }
}

/**
 * The complete API as deployed: every route file on disk behind the security middleware. Routes are
 * discovered, so a new endpoint cannot be left out of the security tests by accident.
 */
export async function createSecurityApp(vars: Record<string, string> = {}) {
  const { db, close, ctx } = createTestContext({ authSecret: AUTH_SECRET })
  const resend = await startFakeResend()
  const env = {
    // Better Auth and BookFlow both relax checks when they notice a test runner.
    NODE_ENV: 'production',
    TEST: '',
    DATABASE_URL: process.env.TEST_FILE_DATABASE_URL!,
    APP_URL,
    BETTER_AUTH_SECRET: AUTH_SECRET,
    BOOKING_LINK_SECRET: ctx.env.bookingLinkSecret,
    EMAIL_FROM: ctx.env.emailFrom,
    RESEND_API_KEY: 'test',
    RESEND_BASE_URL: resend.url,
    ...vars
  }
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]))
  Object.assign(process.env, env)

  // The auth route relies on Nitro's auto-imports.
  Object.assign(globalThis, { defineEventHandler, toWebRequest })
  const files = import.meta.glob<{ default: EventHandler }>(['../../server/api/**/*.ts', '../../server/routes/**/*.ts'])
  const router = createRouter()
  const routes: string[] = []
  for (const [file, load] of Object.entries(files)) {
    const { method, path } = toRoute(file)
    router.use(path, (await load()).default, method)
    routes.push(`${method?.toUpperCase() ?? 'ANY'} ${path}`)
  }
  const pending: Promise<void>[] = []
  const release = (event: Parameters<typeof releaseAppContext>[0]) => void pending.push(releaseAppContext(event))
  const handle = toWebHandler(
    createApp({ onAfterResponse: release, onError: (_error, event) => release(event) }).use(securityMiddleware).use(router)
  )

  afterAll(async () => {
    await Promise.all(pending)
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key)
      else process.env[key] = value
    }
    await resend.close()
    await close()
  })

  // Better Auth puts everything that is not a valid address into one shared bucket.
  const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`

  interface CallOptions {
    body?: unknown
    /** Sent as is, without JSON encoding. */
    raw?: BodyInit
    cookie?: string
    ip?: string
    /** `null` leaves the header out. */
    origin?: string | null
    headers?: Record<string, string>
  }
  /** A same-origin browser request from a fresh IP address unless told otherwise. */
  async function call(method: string, path: string, options: CallOptions = {}) {
    const { body, raw, cookie, ip = randomIp(), origin = APP_URL, headers } = options
    const response = await handle(new Request(`${APP_URL}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        'cf-connecting-ip': ip,
        ...(origin !== null && method !== 'GET' && { origin }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(cookie && { cookie }),
        ...headers
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
      ...(raw instanceof ReadableStream && { duplex: 'half' })
    } as RequestInit))
    const text = await response.text()
    let json
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
    return {
      status: response.status,
      text,
      json,
      headers: response.headers,
      cookie: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    }
  }

  /** Opens a session directly in the database and returns its cookie. Sign-in itself is covered by the auth tests. */
  async function cookieFor(userId: string): Promise<string> {
    const token = randomUUID()
    await db.insert(session).values({ userId, token, expiresAt: new Date(Date.now() + 3_600_000) })
    const signature = createHmac('sha256', AUTH_SECRET).update(token).digest('base64')
    return `bookflow.session_token=${encodeURIComponent(`${token}.${signature}`)}`
  }

  async function createUser(name = 'Test Person') {
    const [created] = await db.insert(user).values({ name, email: `u-${randomUUID()}@test.local`, emailVerified: true }).returning()
    return { ...created!, cookie: await cookieFor(created!.id) }
  }

  const inbox = async (to: string): Promise<SentEmail[]> => {
    await Promise.all(pending)
    return (await fetch(`${resend.url}/inbox?to=${encodeURIComponent(to)}`)).json() as Promise<SentEmail[]>
  }

  return { db, ctx, call, routes, cookieFor, createUser, inbox }
}

export type SecurityApp = Awaited<ReturnType<typeof createSecurityApp>>
