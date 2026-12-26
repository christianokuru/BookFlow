import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { APP_URL, createSecurityApp } from '../helpers/security-app'

const { db, call, inbox } = await createSecurityApp({ GOOGLE_CLIENT_ID: 'client-1', GOOGLE_CLIENT_SECRET: 'google-secret' })
const PASSWORD = 'correct horse battery'
const newEmail = () => `google-${randomUUID()}@test.local`
afterEach(() => vi.restoreAllMocks())

interface Profile { sub: string, email: string, email_verified: boolean, name?: string, picture?: string }
const profile = (over: Partial<Profile> = {}): Profile =>
  ({ sub: randomUUID(), email: newEmail(), email_verified: true, name: 'Ada Obi', picture: 'https://example.com/ada.png', ...over })

/** Answers the one request the server makes to Google; everything else goes through. */
function googleSays(claims: Profile | null) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const real = globalThis.fetch
  const requests: URLSearchParams[] = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    if (!String(input instanceof Request ? input.url : input).startsWith('https://oauth2.googleapis.com/token')) return real(input, init)
    requests.push(new URLSearchParams(String(init!.body)))
    if (!claims) return Response.json({ error: 'invalid_grant' }, { status: 400 })
    return Response.json({
      access_token: 'google-access', refresh_token: 'google-refresh', id_token: `${encode({ alg: 'RS256' })}.${encode(claims)}.x`,
      expires_in: 3600, scope: 'openid email profile', token_type: 'Bearer'
    })
  })
  return requests
}

const TARGETS = { callbackURL: '/dashboard', newUserCallbackURL: '/onboarding', errorCallbackURL: '/register' }
async function start(body: object = {}) {
  const response = await call('POST', '/api/auth/sign-in/social', { body: { provider: 'google', ...TARGETS, ...body } })
  return { ...response, url: response.json?.url ? new URL(response.json.url) : null }
}
/** What happens when Google sends the browser back. */
async function comeBack({ url, cookie }: Awaited<ReturnType<typeof start>>, over: Record<string, string> = {}, cookies = cookie) {
  const query = new URLSearchParams({ state: url!.searchParams.get('state')!, code: 'one-time-code', ...over })
  const response = await call('GET', `/api/auth/callback/google?${query}`, { cookie: cookies })
  const location = new URL(response.headers.get('location')!, APP_URL)
  expect(location.origin).toBe(APP_URL)
  const isSignedIn = (await call('GET', '/api/me', { cookie: response.cookie })).status === 200
  return { ...response, to: location.pathname + location.search, isSignedIn }
}
async function google(claims: Profile) {
  googleSays(claims)
  const result = await comeBack(await start())
  vi.restoreAllMocks()
  return result
}
const signUp = (email: string) => call('POST', '/api/auth/sign-up/email', { body: { name: 'Someone', email, password: PASSWORD } })
const signIn = (email: string, password = PASSWORD) => call('POST', '/api/auth/sign-in/email', { body: { email, password } })
const linkFor = async (email: string, subject: RegExp) => {
  const mail = (await inbox(email)).filter(m => subject.test(m.subject)).at(-1)
  const url = new URL(/https?:\/\/\S+/.exec(mail!.text)![0])
  return url.pathname + url.search
}
const findUser = async (email: string) => (await db.select().from(s.user).where(eq(s.user.email, email)))[0]
const accountsOf = async (email: string) => db.select().from(s.account).where(eq(s.account.userId, (await findUser(email))!.id))

describe('signing in with Google', () => {
  it('asks Google only who the person is, and keeps the secret on the server', async () => {
    const { url, text } = await start()
    expect(url!.origin + url!.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(url!.searchParams.get('redirect_uri')).toBe(`${APP_URL}/api/auth/callback/google`)
    expect(url!.searchParams.get('scope')!.split(' ').sort()).toEqual(['email', 'openid', 'profile'])
    expect(url!.searchParams.get('code_challenge_method')).toBe('S256')
    expect(text).not.toContain('google-secret')
    expect((await call('GET', '/api/sign-in-options')).json).toEqual({ google: true })
  })

  it('creates an account once, without a confirmation email, and signs in the next time', async () => {
    const ada = profile()
    const first = await google(ada)
    expect(first).toMatchObject({ to: '/onboarding', isSignedIn: true })
    expect(first.headers.getSetCookie().find(cookie => cookie.includes('session_token'))).toMatch(/HttpOnly.*SameSite=Lax/i)
    expect(await findUser(ada.email)).toMatchObject({ name: 'Ada Obi', emailVerified: true, image: null })
    expect(await inbox(ada.email)).toEqual([])
    expect(await google(ada)).toMatchObject({ to: '/dashboard', isSignedIn: true })
    expect(await accountsOf(ada.email)).toHaveLength(1)
  })

  it('stores none of Google\'s tokens', async () => {
    const ada = profile()
    await google(ada)
    await google(ada)
    expect(await accountsOf(ada.email)).toMatchObject([{ providerId: 'google', accountId: ada.sub, accessToken: null, refreshToken: null, idToken: null }])
  })

  it('follows the Google account, not the address, when the address changes', async () => {
    const ada = profile()
    await google(ada)
    expect(await google({ ...ada, email: newEmail() })).toMatchObject({ to: '/dashboard', isSignedIn: true })
    expect(await accountsOf(ada.email)).toHaveLength(1)
  })

  it('copes with a missing or very long name', async () => {
    const nameless = profile({ name: undefined })
    await google(nameless)
    expect((await findUser(nameless.email))!.name).toBe(nameless.email.split('@')[0])
    const long = profile({ name: 'a'.repeat(300) })
    await google(long)
    expect((await findUser(long.email))!.name).toHaveLength(100)
  })
})

describe('an address that already has a password', () => {
  it('is linked when it was confirmed, and both ways keep working', async () => {
    const email = newEmail()
    await signUp(email)
    await call('GET', await linkFor(email, /confirm/i))
    expect(await google(profile({ email: email.toUpperCase() }))).toMatchObject({ to: '/dashboard', isSignedIn: true })
    expect((await accountsOf(email)).map(a => a.providerId).sort()).toEqual(['credential', 'google'])
    expect((await signIn(email)).status).toBe(200)
  })

  it('goes to its owner when someone else signed up with it, and their password stops working', async () => {
    const email = newEmail()
    await signUp(email)
    const planted = await linkFor(email, /confirm/i)
    expect(await google(profile({ email }))).toMatchObject({ isSignedIn: true })
    expect((await accountsOf(email)).map(a => a.providerId)).toEqual(['google'])
    expect(await signIn(email)).toMatchObject({ status: 401, cookie: '' })
    expect((await call('GET', planted)).cookie).toBe('')
  })

  it('is not handed over when Google has not confirmed the address', async () => {
    const email = newEmail()
    await signUp(email)
    await call('GET', await linkFor(email, /confirm/i))
    expect(await google(profile({ email, email_verified: false }))).toMatchObject({ to: '/register?error=account_not_linked', isSignedIn: false })
    expect(await accountsOf(email)).toHaveLength(1)
    const unknown = profile({ email_verified: false })
    expect(await google(unknown)).toMatchObject({ isSignedIn: false, to: expect.stringContaining('error=email_not_verified') })
    expect(await findUser(unknown.email)).toBeUndefined()
  })

  it('can get a password later through the reset email', async () => {
    const ada = profile()
    await google(ada)
    await call('POST', '/api/auth/request-password-reset', { body: { email: ada.email, redirectTo: '/reset-password' } })
    const { headers } = await call('GET', await linkFor(ada.email, /reset/i))
    const token = new URL(headers.get('location')!, APP_URL).searchParams.get('token')
    expect((await call('POST', '/api/auth/reset-password', { body: { token, newPassword: PASSWORD } })).status).toBe(200)
    expect((await signIn(ada.email)).status).toBe(200)
    expect(await google(ada)).toMatchObject({ isSignedIn: true })
  })
})

describe('the return from Google', () => {
  it('works only in the browser that started it, and only once', async () => {
    googleSays(profile())
    const attempt = await start()
    expect(await comeBack(attempt, {}, '')).toMatchObject({ isSignedIn: false, to: expect.stringMatching(/^\/(login|register)\?error=/) })
    const next = await start()
    expect(await comeBack(next)).toMatchObject({ isSignedIn: true })
    expect(await comeBack(next)).toMatchObject({ isSignedIn: false })
    expect(await comeBack(next, { state: 'invented' })).toMatchObject({ isSignedIn: false })
  })

  it('leads back to the form after a cancel or a refused code', async () => {
    expect(await comeBack(await start(), { error: 'access_denied' })).toMatchObject({ to: '/register?error=access_denied', isSignedIn: false })
    const requests = googleSays(null)
    expect(await comeBack(await start())).toMatchObject({ to: '/register?error=invalid_code', isSignedIn: false })
    expect(requests[0]!.get('code_verifier')!.length).toBeGreaterThan(42)
  })

  it('never leaves the app', async () => {
    for (const target of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
      for (const field of Object.keys(TARGETS)) expect((await start({ [field]: target })).status, `${field} ${target}`).toBe(403)
    }
  })

  it('offers no way in with a token, and no access to Google\'s data', async () => {
    const ada = profile()
    const { cookie } = await google(ada)
    const token = await call('POST', '/api/auth/sign-in/social', { body: { provider: 'google', idToken: { token: 'x.y.z' } } })
    expect(token.status).toBeGreaterThanOrEqual(400)
    for (const path of ['link-social', 'unlink-account', 'get-access-token', 'refresh-token']) {
      expect((await call('POST', `/api/auth/${path}`, { cookie, body: { provider: 'google', providerId: 'google', callbackURL: '/' } })).status, path).toBe(404)
    }
  })
})
