import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { eq, sql } from 'drizzle-orm'
import { createApp, createRouter, toNodeListener } from 'h3'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { bookings, businesses, customers, emailNotifications, memberships, payments, requestLimits, subscriptions, user } from '../../server/db/schema'
import type { AppContext } from '../../server/lib/context'
import { queuePlanReminders } from '../../server/modules/billing/reminders'
import { sendAuthEmail, sendInvitationEmail } from '../../server/modules/notifications/auth-email'
import { runNotificationCycle } from '../../server/modules/notifications/cycle'
import { dispatchEmails } from '../../server/modules/notifications/dispatch'
import { queueBookingEmails, queueDueReminders } from '../../server/modules/notifications/outbox'
import { listNotifications } from '../../server/modules/notifications/service'
import { applyResendEvent } from '../../server/modules/notifications/webhook'
import { createTestContext, seedBusiness } from '../helpers/context'

interface FakeRequest { headers: IncomingHttpHeaders, body: { from: string, to: string[], reply_to?: string, subject: string, html: string, text: string, attachments?: { filename: string, content: string, content_type: string }[], tags: { name: string, value: string }[] } }
interface FakeReply { status: number, body?: unknown }

let server: Server
let requests: FakeRequest[]
/** Replies used in order; afterwards every request succeeds. */
let replies: FakeReply[]
let test: ReturnType<typeof createTestContext>
let ctx: AppContext
const HOUR = 3_600_000

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let raw = ''
    for await (const chunk of request) raw += chunk
    requests.push({ headers: request.headers, body: JSON.parse(raw) })
    const reply = replies.shift() ?? { status: 200, body: { id: `re_${randomUUID()}` } }
    response.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body ?? {}))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  test = createTestContext({ resendApiKey: 're_test', resendBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` })
  ctx = test.ctx
})
afterAll(async () => {
  await test.close()
  await new Promise(resolve => server.close(resolve))
})
beforeEach(async () => {
  requests = []
  replies = []
  await ctx.db.delete(emailNotifications)
  await ctx.db.delete(bookings)
})

type Seed = Awaited<ReturnType<typeof seedBusiness>>
async function addBooking(seed: Seed, overrides: Partial<typeof bookings.$inferInsert> = {}) {
  const email = `customer-${randomUUID().slice(0, 8)}@test.local`
  const [customer] = await ctx.db.insert(customers).values({ businessId: seed.businessId, name: 'Chidi Okafor', email }).returning()
  const startsAt = overrides.startsAt ?? new Date(Date.now() + 12 * HOUR)
  const endsAt = new Date(startsAt.getTime() + HOUR)
  const [booking] = await ctx.db.insert(bookings).values({
    businessId: seed.businessId, reference: `BF-${randomUUID().slice(0, 8)}`, serviceId: seed.service.id, staffId: seed.staff.id, customerId: customer!.id,
    status: 'confirmed', source: 'public', startsAt, endsAt, busyUntil: endsAt, serviceName: seed.service.name, durationMinutes: 60, bufferMinutes: 0,
    priceMinor: 5_000_000, depositMinor: 2_000_000, currency: 'NGN', customerName: 'Chidi Okafor', customerEmail: email,
    createdAt: new Date(Date.now() - 2 * HOUR), ...overrides
  }).returning()
  return booking!
}
const emails = () => ctx.db.select().from(emailNotifications).orderBy(emailNotifications.template)
const makeDue = () => ctx.db.update(emailNotifications).set({ nextAttemptAt: new Date(Date.now() - 1000) })

describe('queueBookingEmails', () => {
  it.each([
    ['created', 'pending', 'customer', ['booking_pending', 'owner_new_booking']],
    ['created', 'confirmed', 'customer', ['booking_confirmed', 'owner_new_booking']],
    ['created', 'confirmed', 'member', ['booking_confirmed']],
    ['confirmed', 'confirmed', 'member', ['booking_confirmed']],
    ['cancelled', 'cancelled', 'customer', ['booking_cancelled', 'owner_booking_cancelled']],
    ['cancelled', 'cancelled', 'member', ['booking_cancelled']],
    ['rescheduled', 'confirmed', 'customer', ['booking_rescheduled', 'owner_booking_rescheduled']],
    ['rescheduled', 'confirmed', 'member', ['booking_rescheduled']]
  ] as const)('%s (%s) by %s notifies the right people', async (event, status, actor, expected) => {
    const seed = await seedBusiness(ctx.db)
    const booking = await addBooking(seed, { status })
    await queueBookingEmails(ctx.db, ctx, booking.id, event, { actor })
    const rows = await emails()
    expect(rows.map(row => row.template).sort()).toEqual([...expected].sort())
    for (const row of rows) {
      expect(row.recipient).toBe(row.template.startsWith('owner_') ? seed.business.email : booking.customerEmail)
      expect(row.businessId).toBe(seed.businessId)
    }
  })

  it('skips customers without an email but still tells the business', async () => {
    const booking = await addBooking(await seedBusiness(ctx.db), { customerEmail: null, customerPhone: '08030000000' })
    await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'customer' })
    expect((await emails()).map(row => row.template)).toEqual(['owner_new_booking'])
  })

  it('disappears with the transaction and never queues the same event twice', async () => {
    const booking = await addBooking(await seedBusiness(ctx.db))
    await expect(ctx.db.transaction(async (tx) => {
      await queueBookingEmails(tx, ctx, booking.id, 'created', { actor: 'customer' })
      throw new Error('rollback')
    })).rejects.toThrow('rollback')
    expect(await emails()).toHaveLength(0)

    for (let i = 0; i < 2; i++) await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'member' })
    expect(await emails()).toHaveLength(1)
  })

  it('queues every move, even back to an earlier time', async () => {
    const booking = await addBooking(await seedBusiness(ctx.db))
    for (const minute of [1, 2, 3]) {
      await ctx.db.update(bookings).set({ updatedAt: new Date(Date.UTC(2026, 0, 1, 0, minute)) }).where(eq(bookings.id, booking.id))
      await queueBookingEmails(ctx.db, ctx, booking.id, 'rescheduled', { actor: 'member', previousStartsAt: booking.startsAt })
    }
    expect(await emails()).toHaveLength(3)
  })

  it('snapshots recorded payments and stores no customer link', async () => {
    const seed = await seedBusiness(ctx.db)
    const booking = await addBooking(seed)
    await ctx.db.insert(payments).values({ businessId: seed.businessId, bookingId: booking.id, currency: 'NGN', amountMinor: 5_000_000, depositMinor: 2_000_000, paidMinor: 1_500_000, refundedMinor: 500_000 })
    await queueBookingEmails(ctx.db, ctx, booking.id, 'confirmed', { actor: 'member' })
    const [row] = await emails()
    expect(row!.payload).toMatchObject({ paidMinor: 1_000_000, reference: booking.reference, business: { timezone: 'Africa/Lagos' } })
    expect(JSON.stringify(row!.payload)).not.toContain(`${booking.id}.`)
  })
})

describe('dispatchEmails', () => {
  async function queueOne(seedOverrides: Parameters<typeof seedBusiness>[1] = {}, booking: Partial<typeof bookings.$inferInsert> = {}) {
    const seed = await seedBusiness(ctx.db, seedOverrides)
    const created = await addBooking(seed, booking)
    await queueBookingEmails(ctx.db, ctx, created.id, 'created', { actor: 'member' })
    return { seed, booking: created }
  }

  it('sends through the Resend API and records the message id', async () => {
    const { seed, booking } = await queueOne()
    expect(await dispatchEmails(ctx)).toEqual({ sent: 1, failed: 0 })
    const [row] = await emails()
    const [request] = requests
    expect(row).toMatchObject({ status: 'sent', attempts: 1, lastError: null })
    expect(row!.providerMessageId).toMatch(/^re_/)
    expect(row!.sentAt).toBeInstanceOf(Date)
    expect(request!.headers).toMatchObject({ 'authorization': 'Bearer re_test', 'idempotency-key': row!.dedupeKey })
    expect(request!.body).toMatchObject({
      from: '"Ada Beauty via BookFlow" <bookings@test.local>', to: [booking.customerEmail], reply_to: seed.business.email,
      tags: [{ name: 'notification_id', value: row!.id }]
    })
    expect(request!.body.attachments![0]).toMatchObject({ filename: 'booking.ics', content_type: expect.stringContaining('text/calendar') })
  })

  it.each([429, 500])('retries after %i with the same key and content', async (status) => {
    await queueOne()
    replies = [{ status, body: { name: 'rate_limit_exceeded', message: 'Slow down' } }]
    expect(await dispatchEmails(ctx)).toEqual({ sent: 0, failed: 1 })
    const [waiting] = await emails()
    expect(waiting).toMatchObject({ status: 'queued', attempts: 1 })
    expect(waiting!.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + 30_000)
    expect(await dispatchEmails(ctx)).toEqual({ sent: 0, failed: 0 })

    await makeDue()
    expect(await dispatchEmails(ctx)).toEqual({ sent: 1, failed: 0 })
    expect(requests).toHaveLength(2)
    expect(requests[1]!.headers['idempotency-key']).toBe(requests[0]!.headers['idempotency-key'])
    expect(requests[1]!.body).toEqual(requests[0]!.body)
    expect((await emails())[0]).toMatchObject({ status: 'sent', attempts: 2, lastError: null })
  })

  it('gives up after five attempts', async () => {
    await queueOne()
    replies = Array.from({ length: 5 }, () => ({ status: 503 }))
    for (let i = 0; i < 7; i++) {
      await makeDue()
      await dispatchEmails(ctx)
    }
    expect(requests).toHaveLength(5)
    expect((await emails())[0]).toMatchObject({ status: 'failed', attempts: 5 })
  })

  it('does not retry a rejected request', async () => {
    await queueOne()
    replies = [{ status: 422, body: { name: 'validation_error', message: 'Invalid to field' } }]
    await dispatchEmails(ctx)
    await makeDue()
    await dispatchEmails(ctx)
    expect(requests).toHaveLength(1)
    expect((await emails())[0]).toMatchObject({ status: 'failed', lastError: 'Resend 422 validation_error: Invalid to field' })
  })

  it('retries when Resend cannot be reached', async () => {
    await queueOne()
    await dispatchEmails({ ...ctx, env: { ...ctx.env, resendBaseUrl: 'http://127.0.0.1:9' } })
    expect((await emails())[0]).toMatchObject({ status: 'queued', lastError: expect.stringContaining('Could not reach Resend') })
  })

  it('sends each email once when dispatchers run in parallel', async () => {
    const seed = await seedBusiness(ctx.db)
    for (let i = 0; i < 12; i++) {
      const booking = await addBooking(seed, { startsAt: new Date(Date.now() + (24 + i) * HOUR) })
      await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'member' })
    }
    const results = await Promise.all(Array.from({ length: 6 }, () => dispatchEmails(ctx)))
    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(12)
    expect(new Set(requests.map(request => request.headers['idempotency-key'])).size).toBe(12)
    expect(requests).toHaveLength(12)
  })

  it('respects the limit', async () => {
    const seed = await seedBusiness(ctx.db)
    for (let i = 0; i < 3; i++) {
      const booking = await addBooking(seed, { startsAt: new Date(Date.now() + (24 + i) * HOUR) })
      await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'member' })
    }
    expect(await dispatchEmails(ctx, { limit: 2 })).toEqual({ sent: 2, failed: 0 })
  })

  it('leaves a leased row alone and recovers it once the lease expires', async () => {
    await queueOne()
    await ctx.db.update(emailNotifications).set({ status: 'sending', attempts: 1, nextAttemptAt: new Date(Date.now() + 60_000) })
    await dispatchEmails(ctx)
    expect(requests).toHaveLength(0)
    await makeDue()
    expect(await dispatchEmails(ctx)).toEqual({ sent: 1, failed: 0 })
  })

  it('closes a row whose last attempt crashed', async () => {
    await queueOne()
    await ctx.db.update(emailNotifications).set({ status: 'sending', attempts: 5, nextAttemptAt: new Date(0) })
    await dispatchEmails(ctx)
    expect(requests).toHaveLength(0)
    expect((await emails())[0]).toMatchObject({ status: 'failed', lastError: 'Sending was interrupted' })
  })

  it('does not announce a booking that was cancelled in the meantime', async () => {
    const { booking } = await queueOne()
    await ctx.db.update(bookings).set({ status: 'cancelled' }).where(eq(bookings.id, booking.id))
    await queueBookingEmails(ctx.db, ctx, booking.id, 'cancelled', { actor: 'member' })
    await dispatchEmails(ctx)
    expect(requests.map(request => request.body.subject)).toEqual([expect.stringContaining('Booking cancelled')])
    expect((await emails()).map(row => [row.template, row.status])).toEqual([['booking_confirmed', 'skipped'], ['booking_cancelled', 'sent']])
  })

  it('escapes a malicious customer name', async () => {
    const booking = await addBooking(await seedBusiness(ctx.db), { customerName: '<script>alert(1)</script>\r\nBcc: x@test.local' })
    await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'customer' })
    await dispatchEmails(ctx)
    expect(requests).toHaveLength(2)
    for (const { body } of requests) {
      expect(body.html).not.toContain('<script')
      expect(body.subject).not.toMatch(/[\r\n]/)
    }
    expect(requests.some(({ body }) => body.html.includes('&lt;script&gt;'))).toBe(true)
  })

  describe('without an API key', () => {
    it('logs the link in development', async () => {
      const log = vi.spyOn(console, 'info').mockImplementation(() => {})
      const { booking } = await queueOne()
      await dispatchEmails({ ...ctx, env: { ...ctx.env, resendApiKey: undefined } })
      expect(log.mock.calls.flat().join()).toContain(`/booking/${booking.id}.`)
      expect((await emails())[0]).toMatchObject({ status: 'skipped', lastError: null })
      log.mockRestore()
    })

    it('records the reason and logs no link in production', async () => {
      const spies = (['info', 'log', 'error', 'warn'] as const).map(name => vi.spyOn(console, name).mockImplementation(() => {}))
      await queueOne()
      const production = { ...ctx, env: { ...ctx.env, resendApiKey: undefined, isDev: false } }
      await dispatchEmails(production)
      await sendAuthEmail(production, { template: 'reset_password', to: 'a@test.local', name: 'A', url: 'http://localhost/reset?token=SECRET' })
      expect(spies.flatMap(spy => spy.mock.calls.flat()).join()).not.toMatch(/http|SECRET/)
      for (const row of await emails()) expect(row).toMatchObject({ status: 'skipped', lastError: 'RESEND_API_KEY is not configured' })
      spies.forEach(spy => spy.mockRestore())
    })
  })
})

describe('reminders', () => {
  it('queues each due booking once', async () => {
    const booking = await addBooking(await seedBusiness(ctx.db))
    expect(await queueDueReminders(ctx.db)).toBe(1)
    expect(await queueDueReminders(ctx.db)).toBe(0)
    const [row] = await emails()
    expect(row!.dedupeKey).toBe(`reminder:${booking.id}:${Math.floor(booking.startsAt.getTime() / 1000)}`)
    expect(await dispatchEmails(ctx)).toEqual({ sent: 1, failed: 0 })
    expect(requests[0]!.body.subject).toContain('Reminder: Bridal makeup')
  })

  it('ignores bookings that do not need one', async () => {
    const off = await seedBusiness(ctx.db, { settings: { reminderHoursBefore: 0 } })
    await addBooking(off)
    const seed = await seedBusiness(ctx.db)
    const inHours = (hours: number) => new Date(Date.now() + hours * HOUR)
    await addBooking(seed, { startsAt: inHours(30) })
    await addBooking(seed, { startsAt: inHours(-3) })
    await addBooking(seed, { startsAt: inHours(3), status: 'pending' })
    await addBooking(seed, { startsAt: inHours(5), status: 'cancelled' })
    await addBooking(seed, { startsAt: inHours(7), customerEmail: null })
    await addBooking(seed, { startsAt: inHours(9), createdAt: new Date(Date.now() - 0.5 * HOUR) })
    expect(await queueDueReminders(ctx.db)).toBe(0)
  })

  it('skips a reminder that went stale and reminds again for the new time', async () => {
    const seed = await seedBusiness(ctx.db)
    const cancelled = await addBooking(seed)
    const moved = await addBooking(seed, { startsAt: new Date(Date.now() + 15 * HOUR) })
    await queueDueReminders(ctx.db)
    await ctx.db.update(bookings).set({ status: 'cancelled' }).where(eq(bookings.id, cancelled.id))
    const startsAt = new Date(moved.startsAt.getTime() + 2 * HOUR)
    const endsAt = new Date(startsAt.getTime() + HOUR)
    await ctx.db.update(bookings).set({ startsAt, endsAt, busyUntil: endsAt }).where(eq(bookings.id, moved.id))

    expect(await dispatchEmails(ctx)).toEqual({ sent: 0, failed: 0 })
    expect(requests).toHaveLength(0)
    expect((await emails()).map(row => row.status)).toEqual(['skipped', 'skipped'])
    expect(await queueDueReminders(ctx.db)).toBe(1)
  })
})

describe('plan reminders', () => {
  const DAY = 24 * HOUR
  // Reminders look at every business, so none may be left with an end date.
  afterEach(() => ctx.db.update(subscriptions).set({ planId: 'free', currentPeriodEnd: null }))
  const paid = async (endsIn: number, more: object = {}) => {
    const seed = await seedBusiness(ctx.db, { planId: 'starter' })
    const set = (days: number, values: object = {}) => ctx.db.update(subscriptions)
      .set({ currentPeriodEnd: new Date(Date.now() + days * DAY), ...values }).where(eq(subscriptions.businessId, seed.businessId))
    await set(endsIn, more)
    return { ...seed, set }
  }

  it('reminds every owner five days before, a day before and at the end, once each', async () => {
    const shop = await paid(4.9)
    const [partner] = await ctx.db.insert(user).values({ name: 'Bola', email: `bola-${randomUUID()}@test.local`, emailVerified: true }).returning()
    const [staff] = await ctx.db.insert(user).values({ name: 'Staff', email: `staff-${randomUUID()}@test.local`, emailVerified: true }).returning()
    await ctx.db.insert(memberships).values([{ businessId: shop.businessId, userId: partner!.id, role: 'owner' }, { businessId: shop.businessId, userId: staff!.id, role: 'staff' }])
    expect(await queuePlanReminders(ctx.db)).toBe(2)
    expect(await queuePlanReminders(ctx.db)).toBe(0)
    expect(await dispatchEmails(ctx)).toEqual({ sent: 2, failed: 0 })
    expect(requests.map(({ body }) => String(body.to)).sort()).toEqual([shop.owner.email, partner!.email].sort())
    const { subject, text } = requests[0]!.body
    expect(subject).toMatch(/^Your Starter plan ends on .*: Ada Beauty$/)
    expect(text).toContain('₦5,000 a month, or pay ₦50,000 for a year and get 2 months free')
    expect(text).toContain('30 bookings a month, 3 services and 1 staff calendar')
    expect(text).toContain(`/dashboard/billing?business=${shop.business.slug}&renew=starter`)

    for (const [days, expected] of [[0.9, /ends within a day/], [-0.1, /has ended/]] as const) {
      await shop.set(days)
      expect(await queuePlanReminders(ctx.db)).toBe(2)
      await dispatchEmails(ctx)
      expect(requests.at(-1)!.body.subject).toMatch(expected)
    }
  })

  it('leaves everyone else alone', async () => {
    await seedBusiness(ctx.db)
    await paid(5.1)
    await paid(-1.1)
    await paid(2, { requestedPlanId: 'free', requestedAt: new Date() })
    const suspended = await paid(2)
    await ctx.db.update(businesses).set({ suspendedAt: new Date(), suspendedReason: 'Fraud' }).where(eq(businesses.id, suspended.businessId))
    expect(await queuePlanReminders(ctx.db)).toBe(0)
  })

  it('is not sent once the plan has been renewed', async () => {
    const shop = await paid(2)
    expect(await queuePlanReminders(ctx.db)).toBe(1)
    await shop.set(32)
    expect(await dispatchEmails(ctx)).toEqual({ sent: 0, failed: 0 })
    expect(requests).toHaveLength(0)
    expect((await emails())[0]).toMatchObject({ status: 'skipped', template: 'owner_plan_ending', businessId: shop.businessId })
  })
})

describe('account emails', () => {
  it('retries quickly and stores neither the link nor its token', async () => {
    replies = [{ status: 500 }]
    await sendAuthEmail(ctx, { template: 'verify_email', to: 'new@test.local', name: 'New', url: 'http://localhost:3000/api/auth/verify-email?token=SECRETTOKEN' })
    expect(requests).toHaveLength(2)
    expect(requests[0]!.headers['idempotency-key']).toBe(requests[1]!.headers['idempotency-key'])
    expect(requests[1]!.body.html).toContain('SECRETTOKEN')
    const [row] = await emails()
    expect(row).toMatchObject({ status: 'sent', attempts: 2, recipient: 'new@test.local', businessId: null })
    expect(JSON.stringify(row)).not.toMatch(/SECRETTOKEN|http/)
  })

  it('records a failed invitation for the tenant without throwing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const seed = await seedBusiness(ctx.db)
    replies = [{ status: 403, body: { name: 'validation_error', message: 'Domain is not verified' } }]
    await sendInvitationEmail(ctx, { businessId: seed.businessId, to: 'staff@test.local', businessName: 'Ada Beauty', inviterName: 'Ada', role: 'staff', url: 'http://localhost:3000/invite/RAWTOKEN' })
    expect(requests).toHaveLength(1)
    const [row] = await emails()
    expect(row).toMatchObject({ status: 'failed', template: 'member_invitation', businessId: seed.businessId })
    expect(JSON.stringify(row)).not.toContain('RAWTOKEN')
    expect(error.mock.calls.flat().join()).not.toContain('RAWTOKEN')
    error.mockRestore()
  })
})

describe('listNotifications', () => {
  it('returns only the tenant\'s emails, newest first, without provider details', async () => {
    const [mine, other] = [await seedBusiness(ctx.db), await seedBusiness(ctx.db)]
    const row = (businessId: string, minutes: number, extra = {}) => ({
      businessId, template: 'member_invitation' as const, recipient: `r${minutes}@test.local`, dedupeKey: randomUUID(), createdAt: new Date(Date.UTC(2026, 0, 1, 0, minutes)), ...extra
    })
    await ctx.db.insert(emailNotifications).values([
      row(mine.businessId, 1), row(mine.businessId, 2, { status: 'failed', lastError: 'Resend 403 validation_error: only send to owner@platform.test' }),
      row(mine.businessId, 3), row(other.businessId, 4)
    ])
    const first = await listNotifications(ctx, mine.businessId, { page: 1, pageSize: 2 })
    expect(first).toMatchObject({ total: 3, page: 1, pageSize: 2 })
    expect(first.items.map(item => item.recipient)).toEqual(['r3@test.local', 'r2@test.local'])
    expect(first.items[1]!.lastError).toBe('The email could not be sent.')
    expect(first.items[0]).not.toHaveProperty('payload')
    expect((await listNotifications(ctx, mine.businessId, { page: 2, pageSize: 2 })).items.map(item => item.recipient)).toEqual(['r1@test.local'])
  })
})

describe('notification cycle', () => {
  it('queues, sends and cleans up', async () => {
    await addBooking(await seedBusiness(ctx.db))
    await ctx.db.insert(requestLimits).values([
      { key: `old-${randomUUID()}`, count: 1, resetAt: new Date(0) }, { key: `live-${randomUUID()}`, count: 1, resetAt: new Date(Date.now() + HOUR) }
    ])
    expect(await runNotificationCycle(ctx)).toEqual({ payments: { checked: 0, paid: 0 }, reminders: 1, planReminders: 0, emails: { sent: 1, failed: 0 }, photos: 0, cleanup: 1 })
    const kept = (await ctx.db.select().from(requestLimits)).map(row => row.key)
    expect(kept).toContainEqual(expect.stringMatching(/^live-/))
    expect(kept).not.toContainEqual(expect.stringMatching(/^old-/))
  })

  it('runs from the cron task with the Worker bindings', async () => {
    vi.stubGlobal('defineTask', (task: unknown) => task)
    const { default: task } = await import('../../server/tasks/notifications/dispatch')
    vi.unstubAllGlobals()
    await addBooking(await seedBusiness(ctx.db))
    const env = {
      HYPERDRIVE: { connectionString: process.env.TEST_FILE_DATABASE_URL! }, APP_URL: 'https://worker.test', BETTER_AUTH_SECRET: 'a', BOOKING_LINK_SECRET: 'b',
      EMAIL_FROM: 'bookings@worker.test', RESEND_API_KEY: 're_worker', RESEND_BASE_URL: ctx.env.resendBaseUrl
    }
    const { result } = await task.run!({ name: 'notifications:dispatch', payload: {}, context: { cloudflare: { env } } as never })
    expect(result).toMatchObject({ reminders: 1, emails: { sent: 1, failed: 0 } })
    expect(requests[0]!.headers.authorization).toBe('Bearer re_worker')
    expect(requests[0]!.body.html).toContain('https://worker.test/booking/')
  })

  it('keeps sending when queueing reminders fails', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const booking = await addBooking(await seedBusiness(ctx.db))
    await queueBookingEmails(ctx.db, ctx, booking.id, 'created', { actor: 'member' })
    const db = new Proxy(ctx.db, {
      get: (target, key) => key === 'execute' ? () => Promise.reject(new Error('boom')) : Reflect.get(target, key, target)
    })
    expect(await runNotificationCycle({ ...ctx, db })).toMatchObject({ reminders: 'failed', emails: { sent: 1, failed: 0 } })
    error.mockRestore()
  })
})

describe('Resend webhook', () => {
  const key = randomBytes(24)
  let endpoint: Server
  let url: string

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', process.env.TEST_FILE_DATABASE_URL!)
    const { default: handler } = await import('../../server/api/webhooks/resend.post')
    endpoint = createServer(toNodeListener(createApp().use(createRouter().post('/api/webhooks/resend', handler))))
    await new Promise<void>(resolve => endpoint.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}/api/webhooks/resend`
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await new Promise(resolve => endpoint.close(resolve))
  })
  beforeEach(() => void vi.stubEnv('RESEND_WEBHOOK_SECRET', `whsec_${key.toString('base64')}`))

  function post(event: unknown, { age = 0, signingKey = key } = {}) {
    const body = JSON.stringify(event)
    const timestamp = String(Math.floor(Date.now() / 1000) - age)
    const signature = createHmac('sha256', signingKey).update(`msg_1.${timestamp}.${body}`).digest('base64')
    return fetch(url, { method: 'POST', body, headers: { 'content-type': 'application/json', 'svix-id': 'msg_1', 'svix-timestamp': timestamp, 'svix-signature': `v1,${signature}` } })
  }
  async function sentEmail(status: 'sent' | 'sending' = 'sent') {
    const [row] = await ctx.db.insert(emailNotifications).values({
      template: 'verify_email', recipient: 'a@test.local', dedupeKey: randomUUID(), status, providerMessageId: status === 'sent' ? `re_${randomUUID()}` : null
    }).returning()
    return row!
  }
  const statusOf = async (id: string) => (await ctx.db.select().from(emailNotifications).where(eq(emailNotifications.id, id)))[0]!

  it('applies a signed delivery event', async () => {
    const row = await sentEmail()
    expect((await post({ type: 'email.delivered', data: { email_id: row.providerMessageId } })).status).toBe(200)
    expect((await statusOf(row.id)).status).toBe('delivered')
  })

  it('rejects forged and old requests', async () => {
    const row = await sentEmail()
    const event = { type: 'email.bounced', data: { email_id: row.providerMessageId } }
    expect((await post(event, { signingKey: randomBytes(24) })).status).toBe(401)
    expect((await post(event, { age: 301 })).status).toBe(401)
    expect((await fetch(url, { method: 'POST', body: JSON.stringify(event) })).status).toBe(401)
    expect((await statusOf(row.id)).status).toBe('sent')
  })

  it('answers 503 until the secret is configured', async () => {
    vi.stubEnv('RESEND_WEBHOOK_SECRET', '')
    expect((await post({ type: 'email.delivered', data: { email_id: 'x' } })).status).toBe(503)
  })

  it('accepts events it does not know', async () => {
    const row = await sentEmail()
    for (const type of ['email.opened', 'domain.updated', 'constructor']) {
      expect((await post({ type, data: { email_id: row.providerMessageId } })).status).toBe(200)
    }
    expect((await post({ type: 'contact.created', data: { id: 'c1' } })).status).toBe(200)
    expect((await statusOf(row.id)).status).toBe('sent')
  })

  it('never downgrades a final state', async () => {
    const row = await sentEmail()
    const apply = (type: string, extra = {}) => applyResendEvent(ctx, { type, data: { email_id: row.providerMessageId, ...extra } })
    await apply('email.delivered')
    await apply('email.failed')
    expect((await statusOf(row.id)).status).toBe('delivered')
    await apply('email.bounced', { bounce: { message: 'Mailbox does not exist' } })
    await apply('email.delivered')
    expect(await statusOf(row.id)).toMatchObject({ status: 'bounced', lastError: 'Mailbox does not exist' })
  })

  it('handles an event that arrives before the send was recorded', async () => {
    const row = await sentEmail('sending')
    await applyResendEvent(ctx, { type: 'email.delivered', data: { email_id: 're_early', tags: { notification_id: row.id } } })
    expect(await statusOf(row.id)).toMatchObject({ status: 'delivered', providerMessageId: 're_early' })
    const [{ total }] = (await ctx.db.execute<{ total: string }>(sql`SELECT count(*) AS total FROM email_notifications WHERE status = 'delivered'`)).rows as [{ total: string }]
    expect(total).toBe('1')
  })
})
