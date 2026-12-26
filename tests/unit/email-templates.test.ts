import { describe, expect, it } from 'vitest'
import { verifyBookingToken } from '../../server/lib/crypto'
import type { AppEnv } from '../../server/lib/env'
import type { BookingEmailPayload } from '../../server/modules/notifications/snapshot'
import { buildAuthEmail, buildInvitationEmail } from '../../server/modules/notifications/templates/account'
import { buildBookingEmail } from '../../server/modules/notifications/templates/booking'
import { buildCalendar } from '../../server/modules/notifications/templates/ics'
import { fromAddress, greeting, singleLine } from '../../server/modules/notifications/templates/layout'
import type { EmailTemplate } from '../../shared/utils/constants'

const env: AppEnv = {
  databaseUrl: '', appUrl: 'https://bookflow.test', authSecret: 'a', bookingLinkSecret: 'link-secret',
  resendBaseUrl: '', emailFrom: 'BookFlow <bookings@mail.test>', isDev: false
}
const bookingId = '0b8a4b52-6f0e-4c1b-9a53-1f6a3a0d9c11'

type Overrides = Partial<Omit<BookingEmailPayload, 'business'>> & { business?: Partial<BookingEmailPayload['business']> }
function render(template: EmailTemplate, { business, ...overrides }: Overrides = {}) {
  const payload: BookingEmailPayload = {
    reference: 'BF-7KQ2MNPX', status: 'confirmed', startsAt: '2027-01-02T09:00:00+00:00', endsAt: '2027-01-02T10:00:00+00:00',
    updatedAt: '2026-12-26T08:00:00+00:00', serviceName: 'Bridal makeup', staffName: 'Ada', priceMinor: 5_000_000, depositMinor: 2_000_000,
    paidMinor: 0, currency: 'NGN', customerName: 'Chidi Okafor', customerEmail: 'chidi@test.local', customerPhone: '0803 123 4567',
    customerNote: null, cancellationReason: null, ...overrides,
    business: {
      name: 'Ada Beauty', email: 'hello@ada.test', phone: '+234 803 000 0000', address: '12 Marina Road', city: 'Lagos',
      timezone: 'Africa/Lagos', logoAssetId: null, instructions: null, ...business
    }
  }
  return buildBookingEmail(env, { template, bookingId, recipient: 'chidi@test.local', payload: { ...payload }, createdAt: new Date('2026-12-26T08:00:00Z') })
}

describe('booking emails', () => {
  it('shows the appointment in the business timezone with the zone name', () => {
    const { text, subject } = render('booking_confirmed')
    expect(text).toContain('Date: Saturday')
    expect(text).toMatch(/Time: 10:00 – 11:00\nWest Africa (Standard )?Time, GMT\+1/)
    expect(subject).toMatch(/^Booking confirmed: Bridal makeup, Sat.* 2 Jan.* 10:00$/)
  })

  it('links the customer to their booking with a verifiable token', () => {
    const { link, html } = render('booking_confirmed')
    const token = link.replace('https://bookflow.test/booking/', '')
    expect(verifyBookingToken(token, env.bookingLinkSecret)).toBe(bookingId)
    expect(html).toContain(`href="${link}"`)
  })

  it('never puts the customer link in emails to the business', () => {
    const email = render('owner_new_booking', { status: 'pending', customerNote: 'Side entrance please' })
    expect(email.html + email.text).not.toContain('/booking/')
    expect(email.link).toBe(`https://bookflow.test/dashboard/bookings/${bookingId}`)
    expect(email.text).toContain('Side entrance please')
    expect(email.text).toContain('waiting for you to confirm')
    expect(email.replyTo).toBe('chidi@test.local')
  })

  it('says a pending booking is not confirmed and asks for the deposit without claiming payment', () => {
    const { text, subject, attachments } = render('booking_pending', { status: 'pending' })
    expect(text).toContain('not confirmed yet')
    expect(text).toContain('Deposit due: ₦20,000')
    expect(text).not.toMatch(/paid|payment received/i)
    expect(subject).not.toMatch(/confirmed/i)
    expect(attachments).toBeUndefined()
  })

  it('reduces the deposit by money already recorded', () => {
    expect(render('booking_confirmed', { paidMinor: 500_000 }).text).toContain('Deposit due: ₦15,000')
    const settled = render('booking_confirmed', { paidMinor: 2_000_000 }).text
    expect(settled).toContain('Paid so far: ₦20,000')
    expect(settled).not.toContain('Deposit due')
  })

  it('shows the old and new time after a move, and stays honest while pending', () => {
    const { text } = render('booking_rescheduled', { status: 'pending', previousStartsAt: '2027-01-01T09:00:00Z' })
    expect(text).toMatch(/Previously: Fri.* 1 Jan.* 10:00/)
    expect(text).toContain('not confirmed yet')
  })

  it('asks for nothing after a cancellation and keeps the reason between customer and business', () => {
    const customer = render('booking_cancelled', { status: 'cancelled', cancellationReason: 'Internal remark' })
    expect(customer.text).not.toContain('Deposit due')
    expect(customer.html + customer.text).not.toContain('Internal remark')
    expect(customer.attachments).toBeUndefined()
    expect(render('owner_booking_cancelled', { status: 'cancelled', cancellationReason: 'Travelling' }).text).toContain('Reason: Travelling')
  })

  it.each(['booking_confirmed', 'booking_reminder'] as const)('attaches a calendar file to %s', (template) => {
    const [file] = render(template).attachments!
    const ics = Buffer.from(file!.content, 'base64').toString()
    expect(file!.filename).toBe('booking.ics')
    expect(ics).toContain('DTSTART:20270102T090000Z\r\nDTEND:20270102T100000Z')
    expect(ics).toContain('LOCATION:12 Marina Road\\, Lagos')
  })

  it('escapes markup from customers and businesses in every field', () => {
    const attack = '<img src=x onerror=alert(1)>'
    const { html } = render('owner_new_booking', {
      customerName: attack, customerNote: `"><script>${attack}`, serviceName: attack, staffName: attack, business: { name: attack }
    })
    expect(html).not.toContain('<img')
    expect(html).not.toContain('<script')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    const customer = render('booking_confirmed', { business: { instructions: attack, address: attack, phone: '"><b>' } })
    expect(customer.html).not.toContain('<img')
    expect(customer.html).not.toContain('<b>')
  })

  it('uses an absolute logo URL', () => {
    expect(render('booking_confirmed', { business: { logoAssetId: 'abc' } }).html).toContain('src="https://bookflow.test/media/abc"')
  })

  it('keeps line breaks out of subjects', () => {
    const { subject } = render('owner_new_booking', { customerName: 'Eve\r\nBcc: victim@test.local' })
    expect(subject).not.toMatch(/[\r\n]/)
  })
})

describe('sender and greeting', () => {
  it('quotes the business name on the platform address', () => {
    expect(fromAddress('BookFlow <bookings@mail.test>', 'Ada Beauty')).toBe('"Ada Beauty via BookFlow" <bookings@mail.test>')
    expect(fromAddress('bookings@mail.test', 'Ada')).toBe('"Ada via BookFlow" <bookings@mail.test>')
  })

  it('cannot be tricked into another sender', () => {
    const from = fromAddress('BookFlow <bookings@mail.test>', 'X" <ceo@bank.test>,\r\n "Y')
    expect(from).toMatch(/^"[^"<>@\r\n]+" <bookings@mail\.test>$/)
  })

  it('drops names that would become links', () => {
    expect(greeting('Chidi')).toBe('Hi Chidi,')
    expect(greeting('Win at evil.example/now')).toBe('Hello,')
    expect(greeting('x'.repeat(80))).toBe('Hello,')
  })

  it('strips control and direction characters', () => {
    expect(singleLine('a\u202Eb\u0000c\r\nd')).toBe('a b c d')
  })
})

describe('account emails', () => {
  const url = 'https://bookflow.test/api/auth/verify-email?token=abc&callbackURL=%2Fdashboard'
  it.each(['verify_email', 'reset_password'] as const)('%s carries the link in both parts', (template) => {
    const email = buildAuthEmail(env, { template, to: 'a@test.local', name: '<b>Ada</b>', url })
    expect(email.text).toContain(url)
    expect(email.html).toContain(url.replace('&', '&amp;'))
    expect(email.html).not.toContain('<b>')
    expect(email.from).toBe(env.emailFrom)
  })

  it('names the business, inviter and role in an invitation', () => {
    const email = buildInvitationEmail(env, { businessId: bookingId, to: 'b@test.local', businessName: 'Ada <i>Beauty', inviterName: 'Ada', role: 'staff', url: 'https://bookflow.test/invite/tok' })
    expect(email.text).toContain('Ada invited you to the Ada <i>Beauty team')
    expect(email.text).toContain('As a staff member')
    expect(email.html).not.toContain('<i>')
  })
})

describe('calendar file', () => {
  const event = {
    uid: 'x@bookflow', sequence: 1, stamp: new Date(0), startsAt: new Date('2027-01-02T09:00:00Z'), endsAt: new Date('2027-01-02T10:00:00Z'),
    summary: 'Cut; colour, wash \\ dry', description: 'Line one\r\nEND:VEVENT', location: null
  }

  it('escapes text so content cannot add calendar fields', () => {
    const ics = buildCalendar(event)
    expect(ics).toContain('SUMMARY:Cut\\; colour\\, wash \\\\ dry\r\n')
    expect(ics).toContain('DESCRIPTION:Line one\\nEND:VEVENT\r\n')
    expect(ics.match(/^END:VEVENT/gm)).toHaveLength(1)
  })

  it('folds long lines at 75 octets without breaking characters', () => {
    const summary = 'Ọjọ́ ìbí '.repeat(30).trim()
    const ics = buildCalendar({ ...event, summary })
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
    expect(ics.replace(/\r\n /g, '')).toContain(`SUMMARY:${summary}`)
  })
})
