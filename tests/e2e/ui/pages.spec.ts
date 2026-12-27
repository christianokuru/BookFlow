import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'
import { body, bookingInput, createOperator, createOwner, unique } from '../harness/fixtures'
import { expect, test, visit } from './browser'

/** Problems that can be measured without judgement. Empty means none were found, not that a page is fully accessible. */
function inspect(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = []
    const visible = (element: Element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true })
    const describe = (element: Element) => element.outerHTML.slice(0, 140)
    const text = (ids: string | null) => (ids ?? '').split(' ').map(id => document.getElementById(id)?.textContent ?? '').join('')
    const nameOf = (element: Element) => [
      element.getAttribute('aria-label'), text(element.getAttribute('aria-labelledby')), element.textContent, element.getAttribute('title'),
      ...[...(element as HTMLInputElement).labels ?? []].map(label => label.textContent),
      ...[...element.querySelectorAll('img[alt], [aria-label]')].map(child => child.getAttribute('alt') ?? child.getAttribute('aria-label'))
    ].join('').trim()
    const scrolls = (element: Element | null): boolean =>
      !!element && (/auto|scroll/.test(getComputedStyle(element).overflowX) || scrolls(element.parentElement))

    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth > width) problems.push(`page is ${document.documentElement.scrollWidth}px wide in ${width}px`)
    for (const element of document.querySelectorAll('a[href], button, input, select, textarea, [role="switch"], [role="combobox"]')) {
      if (!visible(element) || element.closest('[aria-hidden="true"]') || element.matches('[type="hidden"], [data-hidden]')) continue
      if (!nameOf(element)) problems.push(`no accessible name: ${describe(element)}`)
      const box = element.getBoundingClientRect()
      if (box.width > 1 && (box.right > width + 1 || box.left < -1) && !scrolls(element.parentElement)) problems.push(`cut off: ${describe(element)}`)
    }
    for (const image of document.querySelectorAll('img:not([alt])')) problems.push(`no alt: ${describe(image)}`)
    const headings = [...document.querySelectorAll('h1')].filter(visible).length
    if (headings !== 1) problems.push(`${headings} h1 headings`)
    if (!document.documentElement.lang) problems.push('no language')
    if (!document.title) problems.push('no title')
    return problems
  })
}

async function check(page: Page, paths: string[]) {
  for (const path of paths) {
    await test.step(path, async () => {
      await visit(page, path)
      await expect(page.locator('h1').first()).toBeVisible()
      // Placeholders have gone once the data is there.
      await expect(page.locator('main .animate-pulse')).toHaveCount(0)
      expect.soft(await inspect(page), path).toEqual([])
    })
  }
}

for (const width of [360, 1280]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('public pages', async ({ page, request, newRequest }) => {
      const owner = await createOwner(request, { description: 'Includes lashes.', depositMinor: 1_000_000 })
      const { token } = await body(await (await newRequest()).post(`/api/public/${owner.slug}/bookings`, {
        data: bookingInput(owner.serviceId, 9, `${unique('customer')}@example.test`)
      }), 201)
      await check(page, [
        '/', '/pricing', '/privacy', '/terms', '/login', '/register', '/forgot-password', '/reset-password?token=x', '/verify-email',
        `/${owner.slug}`, `/${owner.slug}/book`, `/${owner.slug}/book?service=${owner.serviceId}`, `/booking/${token}`
      ])
    })

    test('dashboard pages', async ({ page, request }) => {
      const owner = await createOwner(request)
      const booking = await body(await request.post(`${owner.base}/bookings`, {
        data: { ...bookingInput(owner.serviceId, 9, `${unique('customer')}@example.test`), customer: { name: 'Oluwadamilola Adebayo-Ogunleye', email: `${unique('a-rather-long-address')}@example.test`, phone: '08031234567' } }
      }), 201)
      await body(await request.post(`${owner.base}/payments/${booking.payment.id}/transactions`, {
        data: { amountMinor: 1_000_000, method: 'cash', idempotencyKey: randomUUID() }
      }), 201)
      await page.context().addCookies((await request.storageState()).cookies)
      await check(page, [
        '', '/calendar', '/bookings', `/bookings/${booking.id}`, '/customers', `/customers/${booking.customer.id}`, '/services', '/payments',
        `/payments/${booking.payment.id}`, '/analytics', '/team', '/settings', '/settings/booking', '/settings/hours', '/settings/time-off',
        '/settings/payments', '/settings/emails', '/billing'
      ].map(path => `/dashboard${path}`))
    })

    test('admin pages', async ({ page, request, newRequest }) => {
      const owner = await createOwner(request)
      await body(await request.post(`${owner.base}/bookings`, { data: bookingInput(owner.serviceId, 9, `${unique('customer')}@example.test`) }), 201)
      await page.context().addCookies((await (await createOperator(await newRequest())).storageState()).cookies)
      await check(page, ['', '/vendors', `/vendors/${owner.businessId}`, '/payments', '/payments?status=unfinished', '/verifications'].map(path => `/admin${path}`))
    })
  })
}

test('the sign-in form works with the keyboard and shows where focus is', async ({ page, request }) => {
  const { email } = await createOwner(request)
  await visit(page, '/login')
  await page.getByLabel('Email').focus()
  await page.keyboard.type(email)
  for (const name of ['Forgot password?', /^Password/, 'Show password', 'Sign in', 'Create an account']) {
    await page.keyboard.press('Tab')
    const focused = page.locator(':focus')
    await expect(focused).toHaveAccessibleName(name)
    const indicated = await focused.evaluate((element) => {
      const { outlineStyle, boxShadow, textDecorationLine } = getComputedStyle(element)
      return outlineStyle !== 'none' || boxShadow !== 'none' || textDecorationLine !== 'none'
    })
    expect(indicated, String(name)).toBe(true)
  }
})

test('dialogs keep focus inside and return it', async ({ page, request, newRequest }) => {
  const owner = await createOwner(request)
  const booking = await body(await request.post(`${owner.base}/bookings`, { data: bookingInput(owner.serviceId, 9, `${unique('customer')}@example.test`) }), 201)
  const { token } = await body(await (await newRequest()).post(`/api/public/${owner.slug}/bookings`, {
    data: bookingInput(owner.serviceId, 11, `${unique('customer')}@example.test`)
  }), 201)
  await page.context().addCookies((await request.storageState()).cookies)
  const dialog = page.getByRole('dialog')

  /** Opens with the keyboard, as someone who depends on focus would. */
  const opens = async (path: string, opener: string, menuItem?: string) => test.step(`${path}: ${opener} ${menuItem ?? ''}`, async () => {
    if (new URL(page.url(), 'http://x').pathname !== path) await visit(page, path)
    const button = page.getByRole('button', { name: opener, exact: true })
    await button.press('Enter')
    if (menuItem) await page.getByRole('menuitem', { name: menuItem }).press('Enter')
    await expect(dialog).toBeVisible()
    // The drawer library leaves focus on the opener until the first Tab.
    if (opener !== 'More') await expect.poll(() => dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab')
      expect(await dialog.evaluate(element => element.contains(document.activeElement))).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect.soft(button).toBeFocused()
  })

  await opens('/dashboard/services', 'New service')
  await opens('/dashboard/services', 'Actions for Bridal makeup', 'Edit')
  await opens('/dashboard/services', 'Actions for Bridal makeup', 'Delete')
  await opens('/dashboard/services', 'New booking')
  await opens(`/dashboard/bookings/${booking.id}`, 'Reschedule')
  await opens(`/dashboard/bookings/${booking.id}`, 'Cancel booking')
  await opens(`/dashboard/payments/${booking.payment.id}`, 'Record payment')
  await opens(`/booking/${token}`, 'Cancel booking')
  await page.setViewportSize({ width: 390, height: 844 })
  await opens('/dashboard', 'More')
})
