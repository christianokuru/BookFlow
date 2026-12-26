import type { BrowserContext, BrowserContextOptions, Page } from '@playwright/test'
import { DateTime } from 'luxon'
import { expect, openDay, test as base } from '../harness/fixtures'

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

/** Everything a visitor could find in the console: script errors, CSP violations, failed requests. */
export class Problems {
  readonly found: string[] = []
  private readonly expected = new Set<number>()

  /** The browser logs every failed response, including the ones a test provokes. */
  allowStatus(status: number) {
    this.expected.add(status)
  }

  watch(context: BrowserContext) {
    context.on('weberror', ({ error }) => this.found.push(`uncaught: ${error().message}`))
    context.on('console', (message) => {
      if (message.type() !== 'error' && !/hydration/i.test(message.text())) return
      const status = Number(/responded with a status of (\d+)/.exec(message.text())?.[1])
      // How the app finds out that nobody is signed in.
      if (status === 401 && message.location().url.endsWith('/api/me')) return
      if (!this.expected.has(status)) this.found.push(`${message.page()?.url()}: ${message.text()} (${message.location().url})`)
    })
  }
}

interface Fixtures {
  problems: Problems
  /** Another person with their own browser profile and address. */
  newPerson: (options?: BrowserContextOptions) => Promise<Page>
}

export const test = base.extend<Fixtures>({
  problems: [async ({ context }, use) => {
    const problems = new Problems()
    problems.watch(context)
    await use(problems)
    expect(problems.found, 'browser console').toEqual([])
  }, { auto: true }],
  newPerson: async ({ browser, problems, baseURL, locale, timezoneId }, use) => {
    const contexts: BrowserContext[] = []
    await use(async (options = {}) => {
      const ip = `10.9.${contexts.length}.${Math.floor(Math.random() * 254) + 1}`
      const context = await browser.newContext({ baseURL, locale, timezoneId, extraHTTPHeaders: { 'cf-connecting-ip': ip }, ...options })
      problems.watch(context)
      contexts.push(context)
      return context.newPage()
    })
    await Promise.all(contexts.map(context => context.close()))
  }
})
export { expect }

/** Server-rendered pages can be seen before they respond; typing earlier would be lost. */
export async function visit(page: Page, path: string) {
  const response = await page.goto(path)
  await hydrated(page)
  return response
}
export const hydrated = (page: Page) => page.waitForFunction(() => {
  const root = document.querySelector<HTMLElement & { __vue_app__?: { $nuxt?: { isHydrating?: boolean } } }>('#__nuxt')
  return root?.__vue_app__?.$nuxt?.isHydrating === false
})

export async function signIn(page: Page, email: string, password: string) {
  await visit(page, '/login')
  await fillSignIn(page, email, password)
}
export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

/** Picks an hour on the open day all tests use, moving to the next month when needed. */
export async function pickSlot(page: Page, hour: number) {
  const day = openDay()
  const today = DateTime.now().setZone(day.zone)
  await expect(page.getByRole('heading', { name: /\w+ \d{4}$/ })).toBeVisible()
  if (!day.hasSame(today, 'month') && !await page.getByRole('heading', { name: day.setLocale('en-GB').toFormat('LLLL yyyy') }).isVisible()) {
    await page.getByRole('button', { name: 'Next month' }).click()
  }
  await page.getByRole('button', { name: new RegExp(`${day.day} ${day.setLocale('en-GB').toFormat('LLLL')}.*available`) }).click()
  await page.getByRole('button', { name: time(hour), exact: true }).click()
}
export const time = (hour: number) => `${String(hour).padStart(2, '0')}:00`
