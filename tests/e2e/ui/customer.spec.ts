import type { Page } from '@playwright/test'
import { body, bookingInput, createOwner, inbox, linkIn, unique } from '../harness/fixtures'
import { expect, PHONE, pickSlot, test, visit } from './browser'

test.use(PHONE)

async function fillDetails(page: Page, email: string) {
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Full name').fill('Chioma Eze')
  await page.getByLabel('Phone number').fill('08031234567')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
}

test('a customer moves and then cancels a booking from the email', async ({ page, request, newRequest }) => {
  const owner = await createOwner(request)
  const email = `${unique('customer')}@example.test`
  await body(await (await newRequest()).post(`/api/public/${owner.slug}/bookings`, { data: bookingInput(owner.serviceId, 9, email) }), 201)
  await visit(page, linkIn(await inbox.waitFor(email, /request received/i)))

  await page.getByRole('button', { name: 'Change time' }).click()
  await pickSlot(page, 14)
  await page.getByRole('button', { name: 'Move booking' }).click()
  await expect(page.getByRole('heading', { name: 'New time requested' })).toBeVisible()
  await expect(page.getByText(/14:00 – 15:00/)).toBeVisible()
  await inbox.waitFor(email, /new time/i)

  await page.getByRole('button', { name: 'Cancel booking' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Reason').fill('Travelling')
  await dialog.getByRole('button', { name: 'Cancel booking' }).click()
  // The button is gone, so the result takes the focus.
  await expect(page.getByRole('heading', { name: 'Booking cancelled' })).toBeFocused()
  expect((await inbox.waitFor(owner.email, /cancelled by customer/i)).text).toContain('Travelling')
})

test('someone else takes the time while the customer is typing', async ({ page, request, newRequest, problems }) => {
  problems.allowStatus(409)
  const owner = await createOwner(request)
  await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  await pickSlot(page, 9)
  await fillDetails(page, `${unique('slow')}@example.test`)
  await expect(page.getByRole('heading', { name: 'Check and book' })).toBeVisible()
  await body(await (await newRequest()).post(`/api/public/${owner.slug}/bookings`, {
    data: bookingInput(owner.serviceId, 9, `${unique('fast')}@example.test`)
  }), 201)

  await page.getByRole('button', { name: 'Book appointment' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'That time was just taken' })).toBeVisible()
  await pickSlot(page, 10)
  await expect(page.getByRole('button', { name: '09:00', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Continue' }).click()
  // Nothing has to be typed again.
  await expect(page.getByLabel('Full name')).toHaveValue('Chioma Eze')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Book appointment' }).click()
  await expect(page.getByRole('heading', { name: 'Request sent' })).toBeVisible()
})

test('mistakes in the details are explained next to the field', async ({ page, request }) => {
  const owner = await createOwner(request)
  await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  await pickSlot(page, 9)
  await fillDetails(page, 'not-an-address')
  await expect(page.getByRole('heading', { name: 'Your details' })).toBeVisible()
  await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByLabel('Full name')).not.toHaveAttribute('aria-invalid', 'true')
})

test('an unknown address and a broken link say so with a 404', async ({ page, problems }) => {
  problems.allowStatus(404)
  expect((await visit(page, '/no-such-studio'))!.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'No business at this address' })).toBeVisible()
  expect((await visit(page, '/booking/forged.token'))!.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'This booking link does not work' })).toBeVisible()
})

test('a business that paused booking offers its contact details instead', async ({ page, request }) => {
  const owner = await createOwner(request)
  await body(await request.patch(`${owner.base}/settings`, { data: { bookingEnabled: false } }))
  await visit(page, `/${owner.slug}`)
  await expect(page.getByText('Online booking is paused')).toBeVisible()
  await expect(page.getByRole('link', { name: /^Book/ })).toHaveCount(0)
  await visit(page, `/${owner.slug}/book`)
  await expect(page.getByRole('heading', { name: 'Online booking is not available' })).toBeVisible()
})
