import { body, createOwner, inbox, linkIn, PASSWORD, unique } from '../harness/fixtures'
import { expect, fillSignIn, signIn, test, visit } from './browser'

test('a wrong password is refused without saying what was wrong', async ({ page, request, problems }) => {
  problems.allowStatus(401)
  const { email } = await createOwner(request)
  await signIn(page, email, 'not the password')
  const known = page.getByRole('alert').filter({ hasText: /\S/ })
  await expect(known).toBeVisible()
  const message = await known.innerText()
  await signIn(page, `${unique('nobody')}@example.test`, 'not the password')
  await expect(known).toHaveText(message)

  await visit(page, '/login')
  const loads: string[] = []
  page.on('request', request => request.isNavigationRequest() && loads.push(request.url()))
  await fillSignIn(page, email, PASSWORD)
  await expect(page.getByRole('navigation', { name: 'Main' }).first()).toBeVisible()
  await expect(page).toHaveURL(/\/dashboard$/)
  // A second, full page load would swallow whatever is clicked meanwhile.
  await page.waitForLoadState('networkidle')
  expect(loads).toEqual([])
})

test('an unverified account gets a new link instead of a session', async ({ page, request, problems }) => {
  problems.allowStatus(403)
  const email = `${unique('new')}@example.test`
  await body(await request.post('/api/auth/sign-up/email', { data: { name: 'New Person', email, password: PASSWORD } }))
  await inbox.waitFor(email, /confirm/i)
  await signIn(page, email, PASSWORD)
  await expect(page).toHaveURL(/\/verify-email/)
  await expect(page.getByText(email)).toBeVisible()
  await expect.poll(async () => (await inbox.all(email)).length).toBe(2)
  await visit(page, '/dashboard')
  await expect(page).toHaveURL(/\/login/)
})

test('a forgotten password is replaced through the emailed link', async ({ page, request, problems }) => {
  problems.allowStatus(401)
  const { email } = await createOwner(request)
  await visit(page, '/forgot-password')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()

  await visit(page, linkIn(await inbox.waitFor(email, /reset/i)))
  await page.getByLabel('New password', { exact: true }).fill('a completely new one')
  await page.getByLabel('Repeat new password').fill('a completely new one')
  await page.getByRole('button', { name: 'Save password' }).click()
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible()

  await signIn(page, email, PASSWORD)
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible()
  await signIn(page, email, 'a completely new one')
  await expect(page).toHaveURL(/\/dashboard$/)
})

test('an invited staff member sees only what their role allows', async ({ page, request, database, newRequest, problems }) => {
  const owner = await createOwner(request)
  await database.query(`UPDATE subscriptions SET plan_id = 'business' WHERE business_id = $1`, [owner.businessId])
  const email = `${unique('staff')}@example.test`
  const staff = await newRequest()
  await body(await staff.post('/api/auth/sign-up/email', { data: { name: 'Bola Staff', email, password: PASSWORD } }))
  await staff.get(linkIn(await inbox.waitFor(email, /confirm/i)))
  await body(await request.post(`${owner.base}/invitations`, { data: { email, role: 'staff' } }), 201)

  await visit(page, linkIn(await inbox.waitFor(email, /join/i)))
  await page.getByRole('link', { name: 'I already have an account' }).click()
  await fillSignIn(page, email, PASSWORD)
  await page.getByRole('button', { name: 'Accept invitation' }).click()

  const menu = page.getByRole('navigation', { name: 'Main' }).first()
  await expect(menu.getByRole('link', { name: 'Bookings' })).toBeVisible()
  for (const hidden of ['Payments', 'Analytics', 'Settings', 'Billing', 'Services']) {
    await expect(menu.getByRole('link', { name: hidden }), hidden).toHaveCount(0)
  }
  problems.allowStatus(403)
  for (const path of ['payments', 'analytics', 'billing', 'settings/booking', 'settings/emails']) {
    await visit(page, `/dashboard/${path}`)
    await expect(page.getByText('You do not have access to this page'), path).toBeVisible()
  }
  await visit(page, '/dashboard/settings')
  await expect(page).toHaveURL(/\/settings\/hours$/)
  await expect(page.getByText('Monday')).toBeVisible()
  await expect(page.getByRole('switch')).toHaveCount(0)
})

test('leaving a page of one business does not show another account its data', async ({ page, request, newRequest, problems }) => {
  problems.allowStatus(404)
  const [mine, theirs] = [await createOwner(request), await createOwner(await newRequest())]
  await page.context().addCookies((await request.storageState()).cookies)
  await visit(page, '/dashboard/services')
  await expect(page.getByText('Bridal makeup').first()).toBeVisible()
  expect((await page.request.get(`${mine.base}/services`)).status()).toBe(200)
  expect((await page.request.get(`${theirs.base}/services`)).status()).toBe(404)
  // The next person on the same device starts from nothing.
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page).toHaveURL(/\/(login)?$/)
  await page.goBack()
  await expect(page.getByText('Bridal makeup')).toHaveCount(0)
})
