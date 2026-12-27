import type { APIRequestContext, Page } from '@playwright/test'
import { body, createOwner, inbox, linkIn, PASSWORD } from '../harness/fixtures'
import { OPERATOR_EMAIL } from '../harness/operator'
import { expect, hydrated, PHONE, test, visit } from './browser'

test.use(PHONE)

const actAs = async (page: Page, request: APIRequestContext) => page.context().addCookies((await request.storageState()).cookies)

test('an owner pays, sends their ID and gets the badge once the operator approves', async ({ page, request, newRequest, newPerson }) => {
  const owner = await createOwner(request)
  await actAs(page, request)
  await visit(page, '/dashboard/settings/verification')
  await page.getByRole('button', { name: /Get verified for .*5,000/ }).click()
  await page.getByRole('link', { name: 'Pay now' }).click()
  await expect(page.getByText('Now send your details.')).toBeVisible()
  await hydrated(page)

  await expect(page.getByRole('button', { name: 'Send for checking' })).toBeDisabled()
  await page.getByLabel('Your full name').fill('Adaeze Obi')
  await page.getByLabel('Type of ID').click()
  await page.getByRole('option', { name: 'National ID (NIN)' }).click()
  for (const label of ['Photo of your ID', 'Photo of you holding your ID']) {
    await page.getByLabel(label, { exact: true }).setInputFiles('public/icon-512.png')
    await expect(page.getByText(`${label} · received`)).toBeVisible()
  }
  await page.getByLabel('Link to your business page').fill('https://instagram.com/adabeauty')
  await page.getByRole('button', { name: 'Send for checking' }).click()
  await expect(page.getByText('We are checking your details')).toBeVisible()

  const operator = await newRequest()
  await body(await operator.post('/api/auth/sign-up/email', { data: { name: 'Operator', email: OPERATOR_EMAIL, password: PASSWORD } }))
  await operator.get(linkIn(await inbox.waitFor(OPERATOR_EMAIL, /confirm/i)))
  await inbox.waitFor(OPERATOR_EMAIL, new RegExp(owner.slug))
  const desk = await newPerson(PHONE)
  await actAs(desk, operator)
  await visit(desk, '/admin')
  const photo = desk.getByRole('img', { name: 'Holding the ID' })
  // Decrypted by the Worker into a picture the browser can draw.
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await desk.getByRole('button', { name: 'Approve' }).click()
  await desk.getByRole('dialog').getByRole('button', { name: 'Approve' }).click()
  await expect(desk.getByText('Nothing to review')).toBeVisible()

  await inbox.waitFor(owner.email, /is verified/)
  await visit(page, `/${owner.slug}`)
  await page.getByRole('button', { name: /^Verified/ }).click()
  await expect(page.getByText('This does not guarantee the service')).toBeVisible()
})

test('the review page sends everyone else away', async ({ page, request }) => {
  await createOwner(request)
  await actAs(page, request)
  await visit(page, '/admin')
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.getByRole('button', { name: 'Your account' }).click()
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Review verifications' })).toHaveCount(0)
})
