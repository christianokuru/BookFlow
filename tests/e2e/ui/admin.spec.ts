import { body, bookingInput, createOwner, createOperator, inbox, unique } from '../harness/fixtures'
import { expect, PHONE, test, visit } from './browser'

test.use(PHONE)

test('the operator finds a vendor, gives them a plan and suspends them', async ({ page, request, newRequest }) => {
  const owner = await createOwner(request)
  await page.context().addCookies((await (await createOperator(await newRequest())).storageState()).cookies)
  // Without a business of their own they do not end up in the vendor sign-up.
  await visit(page, '/dashboard')
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByText('Paystack is in test mode')).toBeVisible()

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Vendors' }).click()
  await page.getByLabel('Search vendors').fill(owner.slug)
  await page.getByRole('link', { name: `Studio ${owner.slug}` }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText(owner.slug)

  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Change plan' }).click()
  await dialog.getByRole('button', { name: 'Save plan' }).click()
  await inbox.waitFor(owner.email, /is now on Starter/)
  await expect(page.getByText('Starter for 1 month, free of charge')).toBeVisible()

  await page.getByRole('button', { name: 'Suspend' }).click()
  await dialog.getByLabel('Reason').fill('Customers say nobody came.')
  await dialog.getByRole('button', { name: 'Suspend' }).click()
  await expect(page.getByRole('button', { name: 'Lift suspension' })).toBeVisible()
  await inbox.waitFor(owner.email, /has been suspended/)
})

test('a suspended vendor and their customer are told', async ({ page, request, newRequest, database }) => {
  const owner = await createOwner(request)
  const { token } = await body(await (await newRequest()).post(`/api/public/${owner.slug}/bookings`, {
    data: bookingInput(owner.serviceId, 9, `${unique('customer')}@example.test`)
  }), 201)
  await database.query('UPDATE businesses SET suspended_at = now(), suspended_reason = $2 WHERE id = $1', [owner.businessId, 'Reported for fraud.'])
  await visit(page, `/booking/${token}`)
  await expect(page.getByText('BookFlow has suspended this business')).toBeVisible()
  await page.context().addCookies((await request.storageState()).cookies)
  await visit(page, '/dashboard')
  await expect(page.getByText('Reason: Reported for fraud.')).toBeVisible()
})
