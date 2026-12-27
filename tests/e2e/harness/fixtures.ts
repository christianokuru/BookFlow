import { randomInt, randomUUID } from 'node:crypto'
import { test as base, expect, type APIRequestContext, type APIResponse } from '@playwright/test'
import { DateTime } from 'luxon'
import pg from 'pg'
import { OPERATOR_EMAIL } from './operator'
import type { SentEmail } from './resend'

export { expect }
export const PASSWORD = 'correct horse battery'
export const ZONE = 'Africa/Lagos'

export const unique = (prefix: string) => `${prefix}-${randomUUID().slice(0, 8)}`
/** Rate limits are per address, so every test comes from its own. Locally the Worker accepts the header from clients. */
const randomIp = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`

/** The next opening day at least two days ahead: far enough for minimum notice, never a Sunday. */
export function openDay() {
  const day = DateTime.now().setZone(ZONE).startOf('day').plus({ days: 2 })
  return day.weekday === 7 ? day.plus({ days: 1 }) : day
}
export const instant = (hour: number, minute = 0) => openDay().set({ hour, minute }).toUTC().toISO()!

export const inbox = {
  async all(to: string): Promise<SentEmail[]> {
    const response = await fetch(`${process.env.E2E_RESEND_URL}/inbox?to=${encodeURIComponent(to)}`)
    return response.json() as Promise<SentEmail[]>
  },
  /** Email is sent after the response, so wait for it. */
  async waitFor(to: string, subject: RegExp): Promise<SentEmail> {
    let found: SentEmail | undefined
    await expect.poll(async () => {
      found = (await this.all(to)).filter(mail => subject.test(mail.subject)).at(-1)
      return !!found
    }, { message: `email to ${to} with subject ${subject}`, timeout: 15_000 }).toBe(true)
    return found!
  }
}

/** The main link of an email, checked to point at this app. */
export function linkIn(mail: SentEmail): string {
  const url = /https?:\/\/\S+/.exec(mail.text)![0]
  expect(new URL(url).origin).toBe(new URL(process.env.E2E_BASE_URL!).origin)
  expect(mail.html).toContain(url.replaceAll('&', '&amp;'))
  return url
}

export async function body(response: APIResponse, status = 200) {
  expect(response.status(), `${response.url()}: ${await response.text()}`).toBe(status)
  return response.json()
}

export interface Owner { email: string, businessId: string, slug: string, serviceId: string, base: string }

/** Creates a verified owner with a business and one service through the public API. Signs `request` in. */
export async function createOwner(request: APIRequestContext, service: object = {}): Promise<Owner> {
  const slug = unique('e2e')
  const email = `${slug}@example.test`
  await body(await request.post('/api/auth/sign-up/email', { data: { name: 'Ada Obi', email, password: PASSWORD } }))
  await request.get(linkIn(await inbox.waitFor(email, /confirm/i)))
  const business = await body(await request.post('/api/businesses', {
    data: { name: `Studio ${slug}`, slug, category: 'beauty', email }
  }), 201)
  const base = `/api/businesses/${business.id}`
  const created = await body(await request.post(`${base}/services`, {
    data: { name: 'Bridal makeup', priceMinor: 5_000_000, depositMinor: 0, durationMinutes: 60, ...service }
  }), 201)
  return { email, businessId: business.id, slug, serviceId: created.id, base }
}

/** Signs `request` in as the person who runs BookFlow. There is one address, so the account is made once. */
export async function createOperator(request: APIRequestContext): Promise<APIRequestContext> {
  const credentials = { email: OPERATOR_EMAIL, password: PASSWORD }
  if ((await request.post('/api/auth/sign-in/email', { data: credentials })).ok()) return request
  await body(await request.post('/api/auth/sign-up/email', { data: { name: 'Operator', ...credentials } }))
  await request.get(linkIn(await inbox.waitFor(OPERATOR_EMAIL, /confirm/i)))
  await body(await request.post('/api/auth/sign-in/email', { data: credentials }))
  return request
}

export const bookingInput = (serviceId: string, hour: number, email: string) => ({
  serviceId, startsAt: instant(hour), idempotencyKey: randomUUID(), customer: { name: 'Chioma Eze', email, phone: '08031234567' }
})

interface Fixtures {
  ip: string
  database: pg.Client
  /** A visitor with separate cookies, for tests that need two people. */
  newRequest: () => Promise<APIRequestContext>
}

export const test = base.extend<Fixtures>({
  // The Worker's port is only known once it runs, so it cannot be in the config file.
  // eslint-disable-next-line no-empty-pattern
  baseURL: async ({}, use) => use(process.env.E2E_BASE_URL),
  // eslint-disable-next-line no-empty-pattern
  ip: async ({}, use) => use(randomIp()),
  extraHTTPHeaders: async ({ ip }, use) => use({ 'cf-connecting-ip': ip }),
  request: async ({ newRequest }, use) => use(await newRequest()),
  newRequest: async ({ playwright, baseURL }, use) => {
    const contexts: APIRequestContext[] = []
    await use(async () => {
      const context = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { 'origin': baseURL!, 'cf-connecting-ip': randomIp() } })
      contexts.push(context)
      return context
    })
    await Promise.all(contexts.map(context => context.dispose()))
  },
  // eslint-disable-next-line no-empty-pattern
  database: async ({}, use) => {
    const client = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL })
    await client.connect()
    await use(client)
    await client.end()
  }
})
