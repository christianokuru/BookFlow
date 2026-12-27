import type { APIRequestContext, Page } from '@playwright/test'
import { body, createOwner, inbox, unique } from '../harness/fixtures'
import { expect, hydrated, PHONE, pickSlot, test, visit } from './browser'

test.use(PHONE)

const actAs = async (page: Page, request: APIRequestContext) => page.context().addCookies((await request.storageState()).cookies)

async function payNow(page: Page, result: string) {
  await page.getByRole('link', { name: 'Pay now' }).click()
  await expect(page.getByText(result)).toBeVisible()
  await hydrated(page)
}

test('a customer books without paying, and is told not to send money first', async ({ page, request }) => {
  // Set through the API: the interface no longer offers a deposit.
  const owner = await createOwner(request, { depositMinor: 2_000_000 })
  await body(await request.patch(`${owner.base}/settings`, { data: { autoConfirm: true } }))
  const email = `${unique('later')}@example.test`
  const isFreeToBook = async () => {
    await expect(page.getByText('Pay after the service')).toBeVisible()
    await expect(page.getByText(/deposit/i)).toHaveCount(0)
    await expect(page.getByRole('button', { name: /pay/i })).toHaveCount(0)
  }
  await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  await pickSlot(page, 9)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Full name').fill('Chioma Eze')
  await page.getByLabel('Phone number').fill('08031234567')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await isFreeToBook()
  await page.getByRole('button', { name: 'Book appointment' }).click()
  await page.waitForURL(/\/booking\//)
  await isFreeToBook()
  const { text } = await inbox.waitFor(email, /confirmed/i)
  expect(text).not.toMatch(/deposit/i)
})

test('an owner is not offered deposits or online payments', async ({ page, request }) => {
  await createOwner(request)
  await actAs(page, request)
  await visit(page, '/dashboard/settings')
  await expect(page.getByRole('link', { name: 'Booking page' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Online payments' })).toHaveCount(0)
  await visit(page, '/dashboard/services')
  await expect(page.getByText('Bridal makeup')).toBeVisible()
  await expect(page.getByText(/deposit/i)).toHaveCount(0)
})

test('an owner pays for a plan and renews it', async ({ page, request }) => {
  const owner = await createOwner(request)
  await actAs(page, request)
  await visit(page, '/dashboard/billing')
  for (const action of ['Upgrade to Starter', 'Renew for a month']) {
    await page.getByRole('button', { name: action }).click()
    await page.getByRole('dialog').getByRole('button', { name: /Pay .*5,000/ }).click()
    await payNow(page, 'Starter is active.')
  }
  const { plan, invoices } = await body(await request.get(`${owner.base}/subscription`))
  expect(plan.id).toBe('starter')
  expect(invoices).toHaveLength(2)
})

test('a reminder leads to renewing for a year', async ({ page, request, database }) => {
  const owner = await createOwner(request)
  await database.query(`UPDATE subscriptions SET plan_id = 'starter', current_period_end = now() + interval '2 days' WHERE business_id = $1`, [owner.businessId])
  await actAs(page, request)
  await visit(page, `/dashboard/billing?business=${owner.slug}&renew=starter`)
  const dialog = page.getByRole('dialog', { name: 'Renew Starter?' })
  await dialog.getByRole('tab', { name: /Yearly/ }).click()
  await dialog.getByRole('button', { name: /Pay .*50,000/ }).click()
  await payNow(page, 'Starter is active.')
  const { currentPeriodEnd, invoices } = await body(await request.get(`${owner.base}/subscription`))
  expect(invoices).toMatchObject([{ amountMinor: 5_000_000 }])
  expect((Date.parse(currentPeriodEnd) - Date.now()) / 86_400_000).toBeGreaterThan(366)
})

test('a booking link shared before the business changed its address still books', async ({ page, request }) => {
  const owner = await createOwner(request)
  const slug = unique('renamed')
  await body(await request.patch(owner.base, { data: { slug } }))
  const response = await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  expect(response!.request().redirectedFrom()).not.toBeNull()
  await expect(page).toHaveURL(new RegExp(`/${slug}/book\\?service=${owner.serviceId}`))
  await pickSlot(page, 9)
})
