import type { emailNotifications } from '../../../db/schema'
import { createBookingToken } from '../../../lib/crypto'
import type { AppEnv } from '../../../lib/env'
import { formatMoney } from '../../../../shared/utils/money'
import { formatInZone } from '../../../../shared/utils/time'
import type { EmailMessage } from '../resend'
import type { BookingEmailPayload } from '../snapshot'
import { calendarAttachment } from './ics'
import { fromAddress, greeting, renderEmail, singleLine, type EmailContent } from './layout'

type EmailRow = Pick<typeof emailNotifications.$inferSelect, 'template' | 'bookingId' | 'recipient' | 'payload' | 'createdAt'>
type Detail = NonNullable<EmailContent['details']>[number]
type Copy = { subject: string } & Pick<EmailContent, 'heading' | 'paragraphs' | 'notice'>

const shortTime = (iso: string, timeZone: string) =>
  formatInZone(iso, timeZone, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function longDate(iso: string, timeZone: string) {
  return formatInZone(iso, timeZone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function zoneName(iso: string, timeZone: string): string {
  const name = (timeZoneName: 'long' | 'shortOffset') =>
    new Intl.DateTimeFormat('en-GB', { timeZone, timeZoneName }).formatToParts(new Date(iso)).find(part => part.type === 'timeZoneName')!.value
  const [long, offset] = [name('long'), name('shortOffset')]
  return long === offset ? long : `${long}, ${offset}`
}

function timeRange({ startsAt, endsAt, business: { timezone } }: BookingEmailPayload): string {
  const time = (iso: string) => formatInZone(iso, timezone, { hour: '2-digit', minute: '2-digit' })
  return `${time(startsAt)} – ${time(endsAt)}\n${zoneName(startsAt, timezone)}`
}

const depositDue = (p: BookingEmailPayload) => Math.max(0, p.depositMinor - p.paidMinor)

function summary(p: BookingEmailPayload): Detail[] {
  const money = (minor: number) => formatMoney(minor, p.currency)
  const live = p.status !== 'cancelled'
  return [
    { label: 'Service', value: p.serviceName },
    { label: 'Date', value: longDate(p.startsAt, p.business.timezone) },
    { label: 'Time', value: timeRange(p) },
    ...(p.previousStartsAt ? [{ label: 'Previously', value: shortTime(p.previousStartsAt, p.business.timezone) }] : []),
    { label: 'With', value: p.staffName },
    { label: 'Price', value: p.priceMinor ? money(p.priceMinor) : 'Free' },
    ...(p.paidMinor > 0 ? [{ label: 'Paid so far', value: money(p.paidMinor) }] : []),
    ...(live && depositDue(p) ? [{ label: 'Deposit due', value: money(depositDue(p)) }] : []),
    { label: 'Reference', value: p.reference }
  ]
}

function customerCopy(template: EmailRow['template'], p: BookingEmailPayload): Copy {
  const when = shortTime(p.startsAt, p.business.timezone)
  const { name } = p.business
  const hello = greeting(p.customerName)
  const pendingNotice = `Your booking is not confirmed yet. ${name} will review it and you will get another email once it is confirmed.${
    depositDue(p) ? ` A deposit of ${formatMoney(depositDue(p), p.currency)} is due. Open your booking to see how to pay it.` : ''}`

  switch (template) {
    case 'booking_pending':
      return {
        subject: `Booking request received: ${p.serviceName}, ${when}`,
        heading: 'We received your booking request',
        paragraphs: [hello, `Thank you for choosing ${name}. Here is what you asked for.`],
        notice: pendingNotice
      }
    case 'booking_confirmed':
      return {
        subject: `Booking confirmed: ${p.serviceName}, ${when}`,
        heading: 'Your booking is confirmed',
        paragraphs: [hello, `${name} is looking forward to seeing you.`]
      }
    case 'booking_rescheduled':
      return {
        subject: `New time for your booking: ${p.serviceName}, ${when}`,
        heading: 'Your booking has a new time',
        paragraphs: [hello, `Your booking with ${name} was moved. These are the new details.`],
        notice: p.status === 'pending' ? pendingNotice : undefined
      }
    case 'booking_cancelled':
      return {
        subject: `Booking cancelled: ${p.serviceName}, ${when}`,
        heading: 'Your booking was cancelled',
        paragraphs: [hello, `Your booking with ${name} is cancelled and the time has been released. If you have a question, reply to this email.`]
      }
    case 'booking_reminder':
      return {
        subject: `Reminder: ${p.serviceName}, ${when}`,
        heading: 'Your appointment is coming up',
        paragraphs: [hello, `This is a reminder of your booking with ${name}. If you cannot make it, please let them know as early as possible.`]
      }
    default:
      throw new Error(`Not a customer booking template: ${template}`)
  }
}

function ownerCopy(template: EmailRow['template'], p: BookingEmailPayload): Copy {
  const when = shortTime(p.startsAt, p.business.timezone)
  switch (template) {
    case 'owner_new_booking':
      return {
        subject: `New booking: ${p.customerName}, ${p.serviceName}, ${when}`,
        heading: p.status === 'pending' ? 'New booking request' : 'New booking',
        paragraphs: [`${p.customerName} ${p.status === 'pending' ? 'would like to book' : 'booked'} ${p.serviceName}.`],
        notice: p.status === 'pending' ? 'This booking is waiting for you to confirm it. The time is held until you do.' : undefined
      }
    case 'owner_booking_cancelled':
      return {
        subject: `Cancelled by customer: ${p.customerName}, ${p.serviceName}, ${when}`,
        heading: 'A customer cancelled',
        paragraphs: [`${p.customerName} cancelled their booking. The time is available again.`]
      }
    case 'owner_booking_rescheduled':
      return {
        subject: `Moved by customer: ${p.customerName}, ${p.serviceName}, ${when}`,
        heading: 'A customer moved their booking',
        paragraphs: [`${p.customerName} chose a new time.`],
        notice: p.status === 'pending' ? 'This booking is still waiting for you to confirm it.' : undefined
      }
    case 'owner_payment_received': {
      const amount = formatMoney(p.receivedMinor ?? 0, p.currency)
      return {
        subject: `${amount} paid online: ${p.customerName}, ${p.serviceName}, ${when}`,
        heading: `${amount} received`,
        paragraphs: [`${p.customerName} paid ${amount} online for ${p.serviceName}. It will be settled to your bank account, minus fees.`],
        notice: p.status === 'pending'
          ? 'This booking is still waiting for you to confirm it.'
          : p.status === 'cancelled' ? 'This booking was already cancelled when the payment arrived, so you probably owe the customer a refund.' : undefined
      }
    }
    default:
      throw new Error(`Not a business booking template: ${template}`)
  }
}

function customerDetails(p: BookingEmailPayload): Detail[] {
  const optional = (label: string, value: string | null) => value ? [{ label, value }] : []
  return [
    { label: 'Customer', value: p.customerName },
    ...optional('Phone', p.customerPhone),
    ...optional('Email', p.customerEmail),
    ...optional('Note', p.customerNote),
    ...optional('Reason', p.cancellationReason)
  ]
}

/** Renders a queued booking email. The customer's secret link is derived here so it is never stored. */
export function buildBookingEmail(env: AppEnv, row: EmailRow): EmailMessage {
  const p = row.payload as unknown as BookingEmailPayload
  const { business } = p
  const bookingId = row.bookingId!
  const forOwner = row.template.startsWith('owner_')
  const { subject: rawSubject, ...copy } = forOwner ? ownerCopy(row.template, p) : customerCopy(row.template, p)
  const subject = singleLine(rawSubject)
  const address = [business.address, business.city].filter(Boolean).join(', ') || null
  const link = forOwner
    ? `${env.appUrl}/dashboard/bookings/${bookingId}`
    : `${env.appUrl}/booking/${createBookingToken(bookingId, env.bookingLinkSecret)}`

  const content: EmailContent = {
    ...copy,
    preview: `${p.serviceName}, ${shortTime(p.startsAt, business.timezone)}`,
    brand: { name: business.name, logoUrl: business.logoAssetId && `${env.appUrl}/media/${business.logoAssetId}` },
    details: forOwner ? [...customerDetails(p), ...summary(p)] : summary(p),
    button: { label: forOwner ? 'Open booking' : p.status === 'cancelled' ? 'View booking' : 'Manage booking', url: link },
    footer: forOwner
      ? `You receive this because ${business.email} is the contact address of ${business.name} on BookFlow.`
      : `You receive this because a booking was made with ${business.name} using this email address.`
  }
  if (!forOwner) {
    content.contact = { address, phone: business.phone, email: business.email }
    if (business.instructions && p.status !== 'cancelled') content.note = { title: `Instructions from ${business.name}`, text: business.instructions }
  }

  return {
    from: fromAddress(env.emailFrom, business.name),
    to: row.recipient,
    replyTo: forOwner ? p.customerEmail ?? undefined : business.email,
    subject,
    link,
    ...renderEmail(content, subject),
    attachments: !forOwner && p.status === 'confirmed'
      ? [calendarAttachment({
          uid: `${bookingId}@bookflow`,
          sequence: Math.floor(Date.parse(p.updatedAt) / 60_000),
          stamp: row.createdAt,
          startsAt: new Date(p.startsAt),
          endsAt: new Date(p.endsAt),
          summary: `${p.serviceName} at ${business.name}`,
          description: `Reference ${p.reference}`,
          location: address
        })]
      : undefined
  }
}
