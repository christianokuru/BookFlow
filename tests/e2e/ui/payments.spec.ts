import type { APIRequestContext, Page } from '@playwright/test'
import { body, createOwner, inbox, unique, type Owner } from '../harness/fixtures'
import { expect, hydrated, PHONE, pickSlot, test, visit } from './browser'

test.use(PHONE)

const connectBank = async (request: APIRequestContext, owner: Owner) =>
  body(await request.put(`${owner.base}/payout-account`, { data: { bankCode: '058', accountNumber: '0123456789' } }))

const actAs = async (page: Page, request: APIRequestContext) => page.context().addCookies((await request.storageState()).cookies)

async function payNow(page: Page, result: string) {
  await page.getByRole('link', { name: 'Pay now' }).click()
  await expect(page.getByText(result)).toBeVisible()
  await hydrated(page)
}

async function bookWithDeposit(page: Page, owner: Owner, email: string) {
  await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  await pickSlot(page, 9)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByLabel('Full name').fill('Chioma Eze')
  await page.getByLabel('Phone number').fill('08031234567')
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Book and pay deposit' }).click()
  await expect(page.getByRole('heading', { name: 'Pay NGN 20000' })).toBeVisible()
}

test('an owner connects a bank account and a customer pays the deposit, then the balance', async ({ page, request, newPerson }) => {
  const owner = await createOwner(request, { depositMinor: 2_000_000 })
  await body(await request.patch(`${owner.base}/settings`, { data: { autoConfirm: true } }))
  await actAs(page, request)
  await visit(page, '/dashboard/settings/payments')
  await page.getByRole('button', { name: 'Connect bank account' }).click()
  await page.getByRole('button', { name: 'Bank: not chosen' }).click()
  await page.getByRole('option', { name: 'Guaranty Trust Bank' }).click()
  await page.getByLabel('Account number').fill('0123456789')
  await page.getByRole('button', { name: 'Check account' }).click()
  await expect(page.getByText('ADA BEAUTY LTD')).toBeVisible()
  await page.getByRole('button', { name: 'Yes, use this account' }).click()
  await expect(page.getByText('Guaranty Trust Bank · ends in 6789')).toBeVisible()

  const customer = await newPerson(PHONE)
  const email = `${unique('payer')}@example.test`
  await bookWithDeposit(customer, owner, email)
  await payNow(customer, 'Payment received')
  await expect(customer.getByRole('button', { name: /deposit/ })).toHaveCount(0)
  await inbox.waitFor(email, /confirmed/i)
  await inbox.waitFor(owner.email, /paid|payment/i)

  await customer.getByRole('button', { name: /Pay .*30,000.* balance/ }).click()
  await payNow(customer, 'Payment received')
  await expect(customer.getByRole('button', { name: /^Pay / })).toHaveCount(0)
})

test('a customer who leaves the payment page keeps the booking and can pay later', async ({ page, request }) => {
  const owner = await createOwner(request, { depositMinor: 2_000_000 })
  await connectBank(request, owner)
  await bookWithDeposit(page, owner, `${unique('later')}@example.test`)
  await page.getByRole('link', { name: 'Cancel payment' }).click()
  await expect(page.getByText('Payment not completed')).toBeVisible()
  // The address alone cannot claim a payment.
  await visit(page, page.url().replace('payment=unpaid', 'payment=paid'))
  await expect(page.getByText('Payment received')).toHaveCount(0)
  await page.getByRole('button', { name: /Pay .*20,000.* deposit/ }).click()
  await payNow(page, 'Payment received')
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

test('a booking link shared before the business changed its address still books', async ({ page, request }) => {
  const owner = await createOwner(request)
  const slug = unique('renamed')
  await body(await request.patch(owner.base, { data: { slug } }))
  const response = await visit(page, `/${owner.slug}/book?service=${owner.serviceId}`)
  expect(response!.request().redirectedFrom()).not.toBeNull()
  await expect(page).toHaveURL(new RegExp(`/${slug}/book\\?service=${owner.serviceId}`))
  await pickSlot(page, 9)
})
