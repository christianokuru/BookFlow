import type { Page } from '@playwright/test'
import { expect, PHONE, test, visit } from './browser'

const smooth = (page: Page) => page.locator('html.lenis')
/** What `scroll-mt-20` keeps free for the sticky header. */
const HEADER = 80
const top = (page: Page) => page.evaluate(() => window.scrollY)
/** Every scroll position the page passes through while `action` runs its course. */
async function positions(page: Page, action: () => Promise<void>) {
  await page.evaluate(() => {
    const seen: number[] = []
    Object.assign(window, { seen })
    window.addEventListener('scroll', () => seen.push(Math.round(window.scrollY)))
  })
  await action()
  await expect.poll(async () => {
    const before = await top(page)
    await page.waitForTimeout(250)
    return before > 0 && before === await top(page)
  }).toBe(true)
  return page.evaluate(() => new Set((window as unknown as { seen: number[] }).seen).size)
}
const expectSectionInView = async (page: Page, id: string) =>
  expect.poll(() => page.locator(id).evaluate(element => Math.round(element.getBoundingClientRect().top))).toBe(HEADER)

test('the wheel eases on public pages and leaves the rest of the app alone', async ({ page }) => {
  await visit(page, '/')
  await expect(smooth(page)).toHaveCount(1)
  await page.mouse.move(400, 400)
  expect(await positions(page, () => page.mouse.wheel(0, 600))).toBeGreaterThan(10)
  expect(Math.round(await top(page))).toBe(600)

  // A new page starts at the top, whatever was still moving.
  await page.mouse.wheel(0, 600)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Pricing' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Pricing' })).toBeVisible()
  await expect.poll(() => top(page)).toBe(0)

  await page.getByRole('link', { name: 'Sign in' }).first().click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(smooth(page)).toHaveCount(0)
})

test('links to a section glide there, even in the middle of a scroll, and from another page', async ({ page }) => {
  await visit(page, '/')
  expect(await positions(page, () => page.getByRole('link', { name: 'How it works' }).click())).toBeGreaterThan(10)
  await expectSectionInView(page, '#how-it-works')
  await page.mouse.move(400, 400)
  await page.mouse.wheel(0, 900)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Features' }).click()
  await expectSectionInView(page, '#features')
  await visit(page, '/pricing')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Features' }).click()
  await expectSectionInView(page, '#features')
})

test.describe('with reduced motion', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } })
  test('nothing glides', async ({ page }) => {
    await visit(page, '/')
    expect(await positions(page, () => page.getByRole('link', { name: 'How it works' }).click())).toBeLessThan(3)
    await expectSectionInView(page, '#how-it-works')
    await expect(smooth(page)).toHaveCount(0)
  })
})

test.describe('on a phone', () => {
  test.use(PHONE)
  test('scrolling stays native while links still glide', async ({ page }) => {
    await visit(page, '/')
    await page.waitForLoadState('networkidle')
    await expect(smooth(page)).toHaveCount(0)
    expect(await positions(page, () => page.getByRole('link', { name: 'How it works' }).click())).toBeGreaterThan(10)
    await expectSectionInView(page, '#how-it-works')
  })
})
