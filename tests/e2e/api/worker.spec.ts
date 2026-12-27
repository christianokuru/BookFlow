import { request as httpRequest } from 'node:http'
import type { APIRequestContext } from '@playwright/test'
import { createOwner, expect, PASSWORD, test } from '../harness/fixtures'

/** Sends the path exactly as written; browsers and `fetch` would normalise it first. */
function rawPost(baseURL: string, path: string, headers: Record<string, string>): Promise<number> {
  const { hostname, port } = new URL(baseURL)
  return new Promise((resolve, reject) => {
    const request = httpRequest({ hostname, port, path, method: 'POST', headers: { 'content-type': 'application/json', ...headers } }, (response) => {
      response.resume()
      resolve(response.statusCode!)
    })
    request.on('error', reject)
    request.end('{}')
  })
}

test.describe('Worker responses', () => {
  for (const path of ['/', '/login', '/register', '/forgot-password', '/pricing', '/dashboard']) {
    test(`${path} is served with a strict policy and a fresh nonce`, async ({ request }) => {
      const [first, second] = [await request.get(path), await request.get(path)]
      expect(first.status()).toBe(200)
      const headers = first.headers()
      const policy = headers['content-security-policy']!
      const nonce = /'nonce-([^']+)'/.exec(policy)![1]!
      expect(policy).toContain('default-src \'self\'')
      expect(policy).toContain('frame-ancestors \'none\'')
      expect(/script-src[^;]*/.exec(policy)![0]).not.toMatch(/unsafe|https?:/)
      expect(second.headers()['content-security-policy']).not.toContain(nonce)
      const scripts = (await first.text()).match(/<script(?=[\s>])[^>]*>/g) ?? []
      expect(scripts.length).toBeGreaterThan(0)
      expect(scripts.filter(tag => !tag.includes(`nonce="${nonce}"`))).toEqual([])
      expect(headers).toMatchObject({ 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' })
      expect(headers['strict-transport-security']).toContain('max-age=')
    })
  }

  test('forms never put what was typed into the address before the page is interactive', async ({ request }) => {
    for (const path of ['/login', '/register', '/forgot-password', '/reset-password?token=x']) {
      const forms = (await (await request.get(path)).text()).match(/<form[^>]*>/g) ?? []
      expect(forms.length, path).toBeGreaterThan(0)
      for (const form of forms) expect(form, path).toContain('method="post"')
    }
  })

  test('static files are protected against sniffing', async ({ request }) => {
    for (const path of ['/icon.svg', '/sw.js']) {
      expect((await request.get(path)).headers()['x-content-type-options'], path).toBe('nosniff')
    }
  })

  test('unknown pages and slugs are real 404s without internals', async ({ request }) => {
    for (const path of ['/no-such-studio', '/no-such-studio/book', '/api/public/no-such-studio', '/api/nope', '/booking/forged.token']) {
      const response = await request.get(path)
      expect(response.status(), path).toBe(404)
      expect(await response.text(), path).not.toMatch(/node_modules|\.mjs|select "|DrizzleQueryError|at async/)
    }
  })

  test('the icon endpoint is not a proxy to another service', async ({ request }) => {
    expect((await request.get('/api/_nuxt_icon/mdi.json?icons=home')).status()).toBe(404)
  })

  test('nothing the browser downloads contains configuration or secrets', async ({ request }) => {
    const html = await (await request.get('/dashboard')).text()
    const queue = [...html.matchAll(/\/_nuxt\/[\w.-]+\.js/g)].map(match => match[0])
    const seen = new Set<string>()
    while (queue.length) {
      const path = queue.pop()!
      if (seen.has(path)) continue
      seen.add(path)
      const code = await (await request.get(path)).text()
      // BETTER_AUTH_SECRET is not listed: the Better Auth client mentions the name, never a value.
      expect(code, path).not.toMatch(/BOOKING_LINK_SECRET|RESEND_API_KEY|GOOGLE_CLIENT|OPERATOR_EMAILS|HYPERDRIVE|DATABASE_URL|postgres(ql)?:\/\/|e2e-(auth|link|google)-secret/)
      for (const match of code.matchAll(/["'](?:\.\/|\/_nuxt\/|_nuxt\/)([\w.-]+\.js)["']/g)) queue.push(`/_nuxt/${match[1]}`)
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})

test.describe('on workerd', () => {
  test('no spelling of a path skips the Origin check', async ({ baseURL, ip, request }) => {
    const owner = await createOwner(request)
    const cookie = (await request.storageState()).cookies.map(c => `${c.name}=${c.value}`).join('; ')
    const paths = [
      '/api/auth/sign-out', '//api/auth/sign-out', '/api//auth/sign-out', '/%61pi/auth/sign-out', '/api%2fauth/sign-out', '/%2fapi/auth/sign-out',
      '/API/auth/sign-out', '/x/../api/auth/sign-out', '/api/webhooks/../auth/sign-out', '/api/webhooks/%2e%2e/auth/sign-out',
      '/api/webhooks/..%2fauth/sign-out', '/\\api/auth/sign-out', '/api%5cauth/sign-out', '/;/api/auth/sign-out'
    ]
    for (const path of paths) {
      for (const origin of [undefined, 'null', 'https://evil.example', `${baseURL}.evil.example`]) {
        const status = await rawPost(baseURL!, path, { cookie, 'cf-connecting-ip': ip, ...(origin && { origin }) })
        expect([403, 404], `${path} from ${origin}`).toContain(status)
      }
    }
    expect((await request.get(owner.base)).status()).toBe(200)
    expect(await rawPost(baseURL!, '/api/auth/sign-out', { cookie, 'cf-connecting-ip': ip, 'origin': baseURL! })).toBe(200)
    expect((await request.get(owner.base)).status()).toBe(401)
  })

  const guess = (request: APIRequestContext, email: string, i: number, headers = {}) =>
    request.post('/api/auth/sign-in/email', { data: { email, password: `wrong guess ${i}` }, headers })

  test('sign-in is limited by the connecting address and ignores forwarded ones', async ({ request, newRequest }) => {
    const { email } = await createOwner(request)
    const attacker = await newRequest()
    const statuses: number[] = []
    for (let i = 0; i < 7; i++) statuses.push((await guess(attacker, email, i, { 'x-forwarded-for': `198.51.100.${i}` })).status())
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429])
    // Other people are not locked out by it.
    expect((await (await newRequest()).post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })).status()).toBe(200)
  })

  test('redirect targets on other sites are refused', async ({ request }) => {
    for (const target of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)']) {
      const response = await request.post('/api/auth/request-password-reset', { data: { email: 'a@example.test', redirectTo: target } })
      expect(response.status(), target).toBe(403)
    }
  })

  test('public reads are limited at the edge', async ({ request }) => {
    const { slug } = await createOwner(request)
    // The limit is 120 a minute. Batches keep the local database, which has no Hyperdrive pool, out of trouble.
    let limited = 0
    for (let batch = 0; batch < 28 && !limited; batch++) {
      const responses = await Promise.all(Array.from({ length: 10 }, () => request.get(`/api/public/${slug}`)))
      limited = responses.filter(response => response.status() === 429).length
    }
    expect(limited).toBeGreaterThan(0)
  })
})
