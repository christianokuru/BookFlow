import { inbox, linkIn, openDay, PASSWORD, unique } from '../harness/fixtures'
import { expect, PHONE, pickSlot, test, time, visit } from './browser'

test('from sign-up to a completed, paid appointment', async ({ page: owner, newPerson, database }) => {
  test.setTimeout(90_000)
  const slug = unique('studio')
  const ownerEmail = `${slug}@example.test`
  const customerEmail = `${unique('chioma')}@example.test`

  await test.step('the owner registers and confirms their address', async () => {
    await visit(owner, '/register')
    await owner.getByLabel('Your name').fill('Ada Obi')
    await owner.getByLabel('Email').fill(ownerEmail)
    await owner.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await owner.getByRole('button', { name: 'Create account' }).click()
    await expect(owner.getByText(ownerEmail)).toBeVisible()
    await owner.goto(linkIn(await inbox.waitFor(ownerEmail, /confirm/i)))
  })

  await test.step('the owner sets up the business', async () => {
    await expect(owner).toHaveURL(/\/onboarding/)
    await owner.getByLabel('Business name').fill('Glow Studio')
    await owner.getByText('Beauty', { exact: false }).first().click()
    await owner.getByRole('button', { name: 'Continue' }).click()
    await expect(owner.getByRole('heading', { name: 'Where can customers reach you?' })).toBeVisible()
    await owner.getByLabel('Business email').fill(ownerEmail)
    await owner.getByRole('button', { name: 'Continue' }).click()
    await owner.getByLabel('Booking link').fill(slug)
    await expect(owner.getByText('This link is available')).toBeAttached()
    await owner.getByRole('button', { name: 'Continue' }).click()
    await owner.getByRole('button', { name: 'Skip and finish' }).click()
    await expect(owner.getByRole('heading', { name: 'Glow Studio is ready' })).toBeVisible()
  })

  await test.step('the owner adds a service', async () => {
    await owner.getByRole('link', { name: 'Add your first service' }).click()
    await owner.getByRole('button', { name: 'Add your first service' }).click()
    await owner.getByLabel('Name', { exact: false }).first().fill('Bridal makeup')
    await owner.getByLabel('Price').fill('50000')
    await owner.getByLabel('Duration in minutes').fill('60')
    await owner.getByRole('button', { name: 'Add service' }).click()
    await expect(owner.getByText('₦50,000').first()).toBeVisible()
  })

  const weekday = openDay().setLocale('en-GB').toFormat('cccc')
  await test.step('the owner changes the hours', async () => {
    await visit(owner, '/dashboard/settings/hours')
    await owner.getByLabel(`${weekday} opens at`).click()
    await owner.getByRole('option', { name: '11:00' }).click()
    await owner.getByRole('button', { name: 'Save changes' }).click()
    await expect(owner.getByRole('button', { name: 'Save changes' })).toBeHidden()
  })

  const customer = await newPerson(PHONE)
  await test.step('a customer books on a phone', async () => {
    await visit(customer, `/${slug}`)
    await customer.getByRole('link', { name: 'Book Bridal makeup' }).click()
    await pickSlot(customer, 11)
    await expect(customer.getByRole('button', { name: '10:00', exact: true })).toHaveCount(0)
    await customer.getByRole('button', { name: 'Continue' }).click()
    await customer.getByLabel('Full name').fill('Chioma Eze')
    await customer.getByLabel('Phone number').fill('0803 123 4567')
    await customer.getByLabel('Email').fill(customerEmail)
    await customer.getByRole('button', { name: 'Continue' }).click()
    await expect(customer.getByRole('heading', { name: 'Check and book' })).toBeVisible()
    await customer.getByRole('button', { name: 'Book appointment' }).click()
    await expect(customer.getByRole('heading', { name: 'Request sent' })).toBeVisible()
  })

  await test.step('the booking is stored and the customer has the right email', async () => {
    const { rows } = await database.query(`SELECT b.status, b.price_minor::int AS price, b.starts_at, c.email FROM bookings b
      JOIN customers c ON c.id = b.customer_id JOIN businesses o ON o.id = b.business_id WHERE o.slug = $1`, [slug])
    expect(rows).toEqual([{ status: 'pending', price: 5_000_000, starts_at: openDay().set({ hour: 11 }).toJSDate(), email: customerEmail }])
    const mail = await inbox.waitFor(customerEmail, /request received/i)
    expect(mail.text).toContain('Bridal makeup')
    expect(mail.text).toContain('11:00')
    expect(new URL(linkIn(mail)).pathname).toBe(new URL(customer.url()).pathname)
  })

  await test.step('the owner finds and confirms it', async () => {
    await visit(owner, '/dashboard/bookings')
    await owner.getByRole('row', { name: /Chioma Eze/ }).getByRole('link').click()
    await expect(owner.getByRole('heading', { name: 'Chioma Eze' })).toBeVisible()
    await owner.getByRole('button', { name: 'Confirm booking' }).click()
    await owner.getByRole('dialog').getByRole('button', { name: 'Confirm booking' }).click()
    await expect(owner.getByRole('button', { name: 'Confirm booking' })).toHaveCount(0)
    await inbox.waitFor(customerEmail, /booking confirmed/i)
    await visit(customer, new URL(customer.url()).pathname)
    await expect(customer.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible()
  })

  const bookingPath = new URL(owner.url()).pathname
  await test.step('the owner records the payment', async () => {
    await owner.getByRole('link', { name: 'Open payment' }).click()
    await owner.getByRole('button', { name: 'Record payment' }).click()
    const dialog = owner.getByRole('dialog')
    await dialog.getByLabel('Amount received').fill('50000')
    await dialog.getByRole('button', { name: 'Record payment' }).click()
    await expect(dialog).toBeHidden()
    // Nothing is left to pay.
    await expect(owner.getByRole('button', { name: 'Record payment' })).toHaveCount(0)
  })

  await test.step('the owner completes it once it has taken place', async () => {
    await database.query(`UPDATE bookings SET starts_at = starts_at - interval '7 days', ends_at = ends_at - interval '7 days',
      busy_until = busy_until - interval '7 days' WHERE id = $1`, [bookingPath.split('/').pop()])
    await visit(owner, bookingPath)
    await owner.getByRole('button', { name: 'Mark completed' }).click()
    await owner.getByRole('dialog').getByRole('button', { name: 'Mark completed' }).click()
    await expect(owner.getByText('Completed', { exact: true }).first()).toBeVisible()
    await visit(customer, new URL(customer.url()).pathname)
    await expect(customer.getByRole('heading', { name: 'Appointment completed' })).toBeVisible()
    await expect(customer.getByText(time(11))).toBeVisible()
  })
})
