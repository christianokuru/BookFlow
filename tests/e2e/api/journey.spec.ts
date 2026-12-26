import { createHmac, randomUUID } from 'node:crypto'
import { body, bookingInput, createOwner, expect, inbox, instant, linkIn, openDay, PASSWORD, test, unique } from '../harness/fixtures'

test('a booking travels from the public page to a completed, paid appointment', async ({ request, newRequest, database }) => {
  const owner = await createOwner(request)
  const customer = await newRequest()
  const customerEmail = `${unique('customer')}@example.test`
  const date = openDay().toISODate()!

  const { days } = await body(await customer.get(`/api/public/${owner.slug}/availability?serviceId=${owner.serviceId}&from=${date}&to=${date}`))
  expect(days[0].slots[0].startsAt).toBe(instant(9))
  const created = await body(await customer.post(`/api/public/${owner.slug}/bookings`, { data: bookingInput(owner.serviceId, 9, customerEmail) }), 201)
  expect(created.booking).toMatchObject({ status: 'pending', startsAt: instant(9), priceMinor: 5_000_000 })

  const received = await inbox.waitFor(customerEmail, /request received/i)
  expect(received.from).toContain('via BookFlow')
  expect(received.reply_to).toBe(owner.email)
  expect(new URL(linkIn(received)).pathname).toBe(`/booking/${created.token}`)
  await inbox.waitFor(owner.email, /new booking/i)

  const { items } = await body(await request.get(`${owner.base}/bookings`))
  expect(items).toHaveLength(1)
  const path = `${owner.base}/bookings/${items[0].id}`
  await body(await request.post(`${path}/status`, { data: { status: 'confirmed' } }))
  await inbox.waitFor(customerEmail, /booking confirmed/i)

  const { payment } = await body(await request.get(path))
  await body(await request.post(`${owner.base}/payments/${payment.id}/transactions`, {
    data: { amountMinor: 5_000_000, method: 'bank_transfer', idempotencyKey: randomUUID() }
  }), 201)
  expect((await body(await customer.get(`/api/public/bookings/${created.token}`))).outstandingMinor).toBe(0)

  // Not before it has started.
  expect((await request.post(`${path}/status`, { data: { status: 'completed' } })).status()).toBe(409)
  await database.query(`UPDATE bookings SET starts_at = starts_at - interval '7 days', ends_at = ends_at - interval '7 days',
    busy_until = busy_until - interval '7 days' WHERE id = $1`, [items[0].id])
  expect((await body(await request.post(`${path}/status`, { data: { status: 'completed' } }))).status).toBe('completed')
})

test('a customer moves and cancels through the emailed link', async ({ request, newRequest }) => {
  const owner = await createOwner(request)
  const customer = await newRequest()
  const email = `${unique('customer')}@example.test`
  await body(await customer.post(`/api/public/${owner.slug}/bookings`, { data: bookingInput(owner.serviceId, 9, email) }), 201)
  const token = new URL(linkIn(await inbox.waitFor(email, /request received/i))).pathname.split('/').pop()

  const moved = await body(await customer.post(`/api/public/bookings/${token}/reschedule`, { data: { startsAt: instant(13) } }))
  expect(moved.startsAt).toBe(instant(13))
  await inbox.waitFor(email, /new time/i)
  await inbox.waitFor(owner.email, /moved by customer/i)
  expect((await body(await customer.post(`/api/public/bookings/${token}/cancel`, { data: { reason: 'Travelling' } }))).status).toBe('cancelled')
  await inbox.waitFor(email, /cancelled/i)
  expect((await inbox.waitFor(owner.email, /cancelled by customer/i)).text).toContain('Travelling')
  expect((await customer.post(`/api/public/bookings/${token}/cancel`, { data: {} })).status()).toBe(409)
})

test('one of many simultaneous visitors gets the slot', async ({ request, newRequest }) => {
  const owner = await createOwner(request)
  const responses = await Promise.all(Array.from({ length: 12 }, async () =>
    (await newRequest()).post(`/api/public/${owner.slug}/bookings`, { data: bookingInput(owner.serviceId, 10, `${unique('racer')}@example.test`) })))
  expect(responses.map(response => response.status()).sort()).toEqual([201, ...Array<number>(11).fill(409)])
})

test('a password reset ends other sessions', async ({ request, newRequest }) => {
  const { email, base } = await createOwner(request)
  const visitor = await newRequest()
  await body(await visitor.post('/api/auth/request-password-reset', { data: { email, redirectTo: '/reset-password' } }))
  const response = await visitor.get(linkIn(await inbox.waitFor(email, /reset/i)), { maxRedirects: 0 })
  const token = new URL(response.headers().location!).searchParams.get('token')
  await body(await visitor.post('/api/auth/reset-password', { data: { token, newPassword: 'another long password' } }))
  expect((await request.get(base)).status()).toBe(401)
  expect((await visitor.post('/api/auth/sign-in/email', { data: { email, password: PASSWORD } })).status()).toBe(401)
  expect((await visitor.post('/api/auth/sign-in/email', { data: { email, password: 'another long password' } })).status()).toBe(200)
})

test('an invited staff member works on bookings and nothing else', async ({ request, newRequest, database }) => {
  const owner = await createOwner(request)
  await database.query(`UPDATE subscriptions SET plan_id = 'business' WHERE business_id = $1`, [owner.businessId])
  const staff = await newRequest()
  const staffEmail = `${unique('staff')}@example.test`
  await body(await staff.post('/api/auth/sign-up/email', { data: { name: 'Bola Staff', email: staffEmail, password: PASSWORD } }))
  await staff.get(linkIn(await inbox.waitFor(staffEmail, /confirm/i)))
  expect((await staff.get(owner.base)).status()).toBe(404)

  await body(await request.post(`${owner.base}/invitations`, { data: { email: staffEmail, role: 'staff' } }), 201)
  const token = linkIn(await inbox.waitFor(staffEmail, /join/i)).split('/').pop()
  await body(await staff.post('/api/invitations/accept', { data: { token } }))

  await body(await staff.post(`${owner.base}/bookings`, { data: bookingInput(owner.serviceId, 11, `${unique('customer')}@example.test`) }), 201)
  for (const path of ['/payments', '/analytics', '/members', '/subscription', '/notifications']) {
    expect((await staff.get(owner.base + path)).status(), path).toBe(403)
  }
  expect((await staff.patch(owner.base, { data: { name: 'Mine now' } })).status()).toBe(403)
  expect((await staff.post(`${owner.base}/services`, { data: { name: 'Free cut', priceMinor: 0, durationMinutes: 30 } })).status()).toBe(403)
})

test('the cron sends one reminder for a confirmed booking', async ({ request, database }) => {
  const owner = await createOwner(request)
  const email = `${unique('customer')}@example.test`
  await body(await request.patch(`${owner.base}/settings`, { data: { reminderHoursBefore: 168 } }))
  const booking = await body(await request.post(`${owner.base}/bookings`, { data: bookingInput(owner.serviceId, 9, email) }), 201)
  // Bookings made within the last hour are not reminded.
  await database.query(`UPDATE bookings SET created_at = now() - interval '2 hours' WHERE id = $1`, [booking.id])

  for (let run = 0; run < 2; run++) expect((await request.get('/__scheduled?cron=*/5+*+*+*+*')).ok()).toBe(true)
  await inbox.waitFor(email, /^reminder/i)
  expect((await inbox.all(email)).filter(mail => /^reminder/i.test(mail.subject))).toHaveLength(1)
})

test('only a signed delivery report changes the email log', async ({ request }) => {
  const owner = await createOwner(request)
  const email = `${unique('bounce')}@example.test`
  const booking = await body(await request.post(`${owner.base}/bookings`, { data: bookingInput(owner.serviceId, 9, email) }), 201)
  const status = async () => (await body(await request.get(`${owner.base}/notifications`))).items
    .find((item: { recipient: string }) => item.recipient === email).status
  await expect.poll(status).toBe('sent')

  // The fake Resend derives its message id from the idempotency key.
  const raw = JSON.stringify({ type: 'email.bounced', data: { email_id: `email_booking:${booking.id}:created:customer` } })
  const timestamp = Math.floor(Date.now() / 1000)
  const deliver = (secret: string) => {
    const signature = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`msg.${timestamp}.${raw}`).digest('base64')
    return request.post('/api/webhooks/resend', {
      data: raw, headers: { 'content-type': 'application/json', 'svix-id': 'msg', 'svix-timestamp': String(timestamp), 'svix-signature': `v1,${signature}` }
    })
  }
  expect((await deliver(`whsec_${Buffer.from('wrong').toString('base64')}`)).status()).toBe(401)
  expect(await status()).toBe('sent')
  expect((await deliver(process.env.E2E_WEBHOOK_SECRET!)).status()).toBe(200)
  expect(await status()).toBe('bounced')
})
