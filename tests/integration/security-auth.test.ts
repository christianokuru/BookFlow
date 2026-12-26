import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { createSecurityApp } from '../helpers/security-app'

const { db, call, inbox } = await createSecurityApp()
const PASSWORD = 'correct horse battery'
const newEmail = () => `auth-${randomUUID()}@test.local`
afterEach(() => vi.restoreAllMocks())

const signUp = (email: string, over: object = {}, ip?: string) =>
  call('POST', '/api/auth/sign-up/email', { ip, body: { name: 'Ada Obi', email, password: PASSWORD, ...over } })
const signIn = (email: string, password = PASSWORD, ip?: string) => call('POST', '/api/auth/sign-in/email', { ip, body: { email, password } })
const requestReset = (email: string, ip?: string) =>
  call('POST', '/api/auth/request-password-reset', { ip, body: { email, redirectTo: '/reset-password' } })
const findUser = async (email: string) => (await db.select().from(s.user).where(eq(s.user.email, email)))[0]

async function emailedPath(to: string, subject: RegExp): Promise<string> {
  const mail = (await inbox(to)).filter(m => subject.test(m.subject)).at(-1)
  const url = new URL(/https?:\/\/\S+/.exec(mail!.text)![0])
  return url.pathname + url.search
}
const verifyLink = (email: string) => emailedPath(email, /confirm/i)

async function verifiedUser() {
  const email = newEmail()
  await signUp(email)
  await call('GET', await verifyLink(email))
  return email
}
async function resetToken(email: string) {
  await requestReset(email)
  const { headers } = await call('GET', await emailedPath(email, /reset/i))
  return new URL(headers.get('location')!, 'http://localhost:3000').searchParams.get('token')!
}

describe('email verification', () => {
  it('is required before the first session exists', async () => {
    const email = newEmail()
    expect((await signUp(email)).cookie).toBe('')
    const early = await signIn(email)
    expect(early).toMatchObject({ status: 403, cookie: '', json: { code: 'EMAIL_NOT_VERIFIED' } })

    const verified = await call('GET', await verifyLink(email))
    expect(verified.status).toBe(302)
    const [cookie] = verified.headers.getSetCookie()
    expect(cookie).toMatch(/HttpOnly/)
    expect(cookie).toMatch(/SameSite=Lax/)
    expect((await call('GET', '/api/me', { cookie: verified.cookie })).json.user.email).toBe(email)
  })

  it('cannot be claimed or changed by the client', async () => {
    const email = newEmail()
    await signUp(email, { emailVerified: true, id: randomUUID(), role: 'admin' })
    expect((await findUser(email))!.emailVerified).toBe(false)

    const verified = await verifiedUser()
    const { cookie } = await signIn(verified)
    await call('POST', '/api/auth/update-user', { cookie, body: { emailVerified: false, email: newEmail() } })
    expect((await call('POST', '/api/auth/change-email', { cookie, body: { newEmail: newEmail() } })).status).toBe(400)
    expect(await findUser(verified)).toMatchObject({ emailVerified: true })
  })

  it('does not sign anyone in when a link is used again', async () => {
    const email = newEmail()
    await signUp(email)
    const link = await verifyLink(email)
    expect((await call('GET', link)).cookie).not.toBe('')
    expect((await call('GET', link)).cookie).toBe('')
  })
})

describe('account enumeration', () => {
  it('sign-up answers the same for new and existing addresses', async () => {
    const existing = await verifiedUser()
    const shape = async (email: string, over?: object) => {
      const { status, cookie, json } = await signUp(email, over)
      return { status, cookie, keys: Object.keys(json.user ?? json).sort(), verified: json.user?.emailVerified, token: json.token }
    }
    expect(await shape(existing)).toEqual(await shape(newEmail()))
    // Rejections must not depend on the address either.
    for (const over of [{ name: 'x'.repeat(101) }, { name: ' ' }, { password: 'short' }]) {
      expect([over, await shape(existing, over)]).toEqual([over, await shape(newEmail(), over)])
    }
  })

  it('sign-in and reset do not reveal whether an address is registered', async () => {
    const existing = await verifiedUser()
    const wrong = await signIn(existing, 'not the password')
    const unknown = await signIn(newEmail(), 'not the password')
    expect([wrong.status, wrong.json]).toEqual([401, unknown.json])
    const known = await requestReset(existing)
    expect([known.status, known.json]).toEqual([200, (await requestReset(newEmail())).json])
  })
})

describe('password reset', () => {
  it('works once, ends every session and replaces the password', async () => {
    const email = await verifiedUser()
    const sessions = [(await signIn(email)).cookie, (await signIn(email)).cookie]
    const token = await resetToken(email)
    const reset = (newPassword: string) => call('POST', '/api/auth/reset-password', { body: { token, newPassword } })

    expect((await reset('short')).status).toBe(400)
    expect((await reset('a different password')).status).toBe(200)
    expect((await reset('yet another password')).status).toBe(400)
    for (const cookie of sessions) expect((await call('GET', '/api/me', { cookie })).status).toBe(401)
    expect((await signIn(email)).status).toBe(401)
    expect((await signIn(email, 'a different password')).status).toBe(200)
  })

  it('refuses an expired token', async () => {
    const email = await verifiedUser()
    const token = await resetToken(email)
    await db.update(s.verification).set({ expiresAt: new Date(Date.now() - 1000) })
    expect((await call('POST', '/api/auth/reset-password', { body: { token, newPassword: 'a different password' } })).status).toBe(400)
  })
})

describe('redirects', () => {
  const targets = [
    'https://evil.example', '//evil.example', '/\\evil.example', '/%5cevil.example', 'javascript:alert(1)', 'http://localhost:3000@evil.example', '/\t/evil.example'
  ]
  it.each(targets)('never lead to another site: %j', async (target) => {
    const email = await verifiedUser()
    expect((await call('POST', '/api/auth/sign-in/email', { body: { email, password: PASSWORD, callbackURL: target } })).status).toBe(403)
    expect((await signUp(newEmail(), { callbackURL: target })).status).toBe(403)
    expect((await call('POST', '/api/auth/request-password-reset', { body: { email, redirectTo: target } })).status).toBe(403)

    const other = newEmail()
    await signUp(other)
    const link = new URL(await verifyLink(other), 'http://localhost:3000')
    link.searchParams.set('callbackURL', target)
    const response = await call('GET', link.pathname + link.search)
    expect(response.status).toBe(403)
    expect(response.headers.get('location')).toBeNull()
  })
})

describe('sessions', () => {
  it('end at sign-out and cannot be forged', async () => {
    const email = await verifiedUser()
    const { cookie } = await signIn(email)
    const tampered = `${cookie.slice(0, -6)}AAAA%3D`
    expect((await call('GET', '/api/me', { cookie: tampered })).status).toBe(401)
    expect((await call('GET', '/api/me', { cookie: cookie.split('.').slice(0, 2).join('.') })).status).toBe(401)
    expect((await call('GET', '/api/me', { cookie })).status).toBe(200)
    await call('POST', '/api/auth/sign-out', { cookie, body: {} })
    expect((await call('GET', '/api/me', { cookie })).status).toBe(401)
  })

  it('use a Secure, prefixed cookie on HTTPS', async () => {
    const { createAuth } = await import('../../server/lib/auth')
    const { createTestContext } = await import('../helpers/context')
    const { ctx, close } = createTestContext({ appUrl: 'https://bookflow.example' })
    const { authCookies } = await createAuth(ctx).$context
    expect(authCookies.sessionToken.name).toBe('__Secure-bookflow.session_token')
    expect(authCookies.sessionToken.attributes).toMatchObject({ secure: true, httpOnly: true, sameSite: 'lax' })
    await close()
  })
})

describe('rate limits', () => {
  const statuses = async (count: number, attempt: (i: number) => Promise<{ status: number }>) => {
    const result: number[] = []
    for (let i = 0; i < count; i++) result.push((await attempt(i)).status)
    return result
  }
  const blockedAfter = (allowed: number, status: number) => [...Array<number>(allowed).fill(status), 429, 429]

  it('stop password guessing after 5 tries, whatever forwarding headers claim', async () => {
    const email = await verifiedUser()
    const ip = '203.0.113.7'
    const guess = (i: number) => call('POST', '/api/auth/sign-in/email', {
      ip, body: { email, password: `wrong guess ${i}` }, headers: { 'x-forwarded-for': `198.51.100.${i}`, 'x-real-ip': `198.51.100.${i}`, 'forwarded': `for=198.51.100.${i}` }
    })
    expect(await statuses(7, guess)).toEqual(blockedAfter(5, 401))
    expect((await signIn(email, PASSWORD, ip)).status).toBe(429)
    expect((await signIn(email, PASSWORD, '203.0.113.8')).status).toBe(200)
  })

  it('hold under parallel guesses and across one IPv6 network', async () => {
    const email = await verifiedUser()
    const parallel = await Promise.all(Array.from({ length: 25 }, () => signIn(email, 'wrong password', '203.0.113.9')))
    expect(parallel.filter(r => r.status !== 429)).toHaveLength(5)
    expect(await statuses(7, i => signIn(email, 'wrong password', `2001:db8:1:1::${i + 1}`))).toEqual(blockedAfter(5, 401))
  })

  it('cannot be split up by spelling the path differently', async () => {
    const email = await verifiedUser()
    const paths = ['', '?a=1', '/', '//', '?b=2', '', '', ''].map(suffix => `/api/auth/sign-in/email${suffix}`)
      .concat('/api/auth//sign-in/email', '/api/auth/sign-in//email', '/api/auth/sign-in/%65mail', '/api/auth/sign-in%2femail')
    const results = await Promise.all(paths.map(path => call('POST', path, { ip: '203.0.113.10', body: { email, password: 'wrong password' } })))
    expect(results.filter(r => r.status === 401).length).toBeLessThanOrEqual(5)
  })

  it('cap sign-ups, reset and verification emails per address', async () => {
    const email = newEmail()
    expect(await statuses(12, () => signUp(newEmail(), {}, '203.0.113.11'))).toEqual(blockedAfter(10, 200))
    expect(await statuses(7, () => requestReset(email, '203.0.113.12'))).toEqual(blockedAfter(5, 200))
    const resend = () => call('POST', '/api/auth/send-verification-email', { ip: '203.0.113.13', body: { email } })
    expect(await statuses(7, resend)).toEqual(blockedAfter(5, 200))
  })

  it('protect one inbox from many addresses, without telling the caller', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const email = await verifiedUser()
    const answers = await statuses(12, () => requestReset(email))
    expect(new Set(answers)).toEqual(new Set([200]))
    expect((await inbox(email)).length).toBeLessThanOrEqual(8)
  })

  it('let a person reset their password after someone else used up their verification emails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const email = newEmail()
    await signUp(email)
    for (let i = 0; i < 8; i++) await signIn(email)
    await requestReset(email)
    expect((await inbox(email)).some(mail => /reset/i.test(mail.subject))).toBe(true)
  })
})

describe('profile', () => {
  it('keeps names short and drops images, because other people see them', async () => {
    const email = await verifiedUser()
    const { cookie } = await signIn(email)
    const update = (body: object) => call('POST', '/api/auth/update-user', { cookie, body })
    expect((await update({ name: 'x'.repeat(101) })).status).toBe(400)
    await update({ name: '  Ada\r\nBcc: x ', image: 'javascript:alert(1)' })
    expect(await findUser(email)).toMatchObject({ name: 'Ada  Bcc: x', image: null })
  })
})
