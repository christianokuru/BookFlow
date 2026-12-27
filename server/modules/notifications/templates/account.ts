import type { AppEnv } from '../../../lib/env'
import { formatInZone } from '../../../../shared/utils/time'
import { PLATFORM } from '../../../../shared/utils/constants'
import { formatMoney } from '../../../../shared/utils/money'
import { planPrice, YEAR_FREE_MONTHS } from '../../../../shared/utils/plans'
import type { PlanReminderPayload } from '../../billing/reminders'
import type { AccountNotice, AuthEmail, InvitationEmail, PayoutChangedEmail, VerificationEmail } from '../auth-email'
import type { EmailMessage } from '../resend'
import { greeting, renderEmail, singleLine, type EmailContent } from './layout'

const brand = { name: 'BookFlow' }

function compose(env: AppEnv, to: string, subject: string, content: Omit<EmailContent, 'brand'>): EmailMessage {
  const line = singleLine(subject)
  return { from: env.emailFrom, to, subject: line, link: content.button.url, ...renderEmail({ brand, ...content }, line) }
}

/** The expiry times mirror server/lib/auth.ts. */
export function buildAuthEmail(env: AppEnv, { template, to, name, url }: AuthEmail): EmailMessage {
  if (template === 'verify_email') {
    return compose(env, to, 'Confirm your email address', {
      preview: 'One click and your BookFlow account is ready.',
      heading: 'Confirm your email address',
      paragraphs: [greeting(name), 'Confirm this address to finish setting up your BookFlow account. The link works for 24 hours.'],
      button: { label: 'Confirm email', url },
      footer: 'If you did not create a BookFlow account, you can ignore this email.'
    })
  }
  return compose(env, to, 'Reset your password', {
    preview: 'Choose a new password for your BookFlow account.',
    heading: 'Reset your password',
    paragraphs: [
      greeting(name),
      'Someone asked to reset the password of your BookFlow account. The link works once, for 1 hour. Setting a new password signs you out on all devices.'
    ],
    button: { label: 'Choose a new password', url },
    footer: 'If this was not you, ignore this email. Your password stays the same.'
  })
}

export function buildInvitationEmail(env: AppEnv, input: InvitationEmail): EmailMessage {
  const access = input.role === 'admin'
    ? 'As an admin you can manage bookings, services, customers and payments.'
    : 'As a staff member you can manage bookings and customers.'
  return compose(env, input.to, `Join ${input.businessName} on BookFlow`, {
    preview: `${input.inviterName} invited you to the ${input.businessName} team.`,
    heading: `Join ${input.businessName}`,
    paragraphs: [`${input.inviterName} invited you to the ${input.businessName} team on BookFlow. ${access}`, `Accept the invitation with this email address: ${input.to}`],
    button: { label: 'Accept invitation', url: input.url },
    footer: 'If you were not expecting this invitation, you can ignore this email.'
  })
}

export function buildPayoutChangedEmail(env: AppEnv, { to, businessName, change }: PayoutChangedEmail): EmailMessage {
  return compose(env, to, `Payout account changed: ${businessName}`, {
    preview: 'Check that this was you.',
    heading: 'Your payout account was changed',
    paragraphs: [change],
    notice: 'If this was not you, open your payment settings and correct the account now, then change your password.',
    button: { label: 'Open payment settings', url: `${env.appUrl}/dashboard/settings/payments` },
    footer: `You receive this because you own ${businessName} on BookFlow.`
  })
}

export function buildVerificationEmail(env: AppEnv, { to, businessName, decision, note }: VerificationEmail): EmailMessage {
  const copy = {
    approve: { subject: `${businessName} is verified`, text: 'Customers now see the Verified badge on your booking page and on their bookings. Keep your business name as it is: the badge belongs to the name we checked.' },
    return: { subject: `More details needed: ${businessName}`, text: 'We could not finish checking your business yet. Send your details again; you do not pay a second time.' },
    refuse: { subject: `${businessName} is not verified`, text: 'We could not verify your business, so it does not have the Verified badge. Your booking page keeps working.' }
  }[decision]
  return compose(env, to, copy.subject, {
    preview: copy.text,
    heading: copy.subject,
    paragraphs: [copy.text],
    notice: note ?? undefined,
    button: { label: 'Open verification', url: `${env.appUrl}/dashboard/settings/verification` },
    footer: `You receive this because you own ${businessName} on BookFlow. The photos you sent have been deleted.`
  })
}

export function buildReviewRequestEmail(env: AppEnv, { to, businessName }: { to: string, businessName: string }): EmailMessage {
  return compose(env, to, `To review: ${businessName}`, {
    preview: 'A business has paid for verification and sent its details.',
    heading: `${businessName} wants to be verified`,
    paragraphs: ['The fee is paid and the details are in. Check them and decide.'],
    button: { label: 'Review', url: `${env.appUrl}/admin/verifications` },
    footer: 'You receive this because you run BookFlow.'
  })
}

export function buildAccountNoticeEmail(env: AppEnv, { to, businessName, change }: AccountNotice): EmailMessage {
  const day = (date: Date) => formatInZone(date, PLATFORM.timezone, { day: 'numeric', month: 'long', year: 'numeric' })
  const copy = {
    suspended: { subject: `${businessName} has been suspended`, text: 'Your booking page is offline and you cannot take new bookings. You can still sign in and see your records, and customers can still open and cancel the bookings they have.' },
    reinstated: { subject: `${businessName} is back online`, text: 'The suspension has been lifted. Your booking page is online and customers can book again.' },
    plan: change.type === 'plan'
      ? { subject: `${businessName} is now on ${change.planName}`, text: change.until ? `BookFlow has switched on the ${change.planName} plan for you until ${day(change.until)}.` : `BookFlow has moved you to the ${change.planName} plan. Your records are kept.` }
      : { subject: '', text: '' }
  }[change.type]
  return compose(env, to, copy.subject, {
    preview: copy.text,
    heading: copy.subject,
    paragraphs: [copy.text],
    notice: change.type === 'suspended' ? `Reason: ${change.reason}` : undefined,
    button: { label: 'Open BookFlow', url: `${env.appUrl}/dashboard` },
    footer: `You receive this because you own ${businessName} on BookFlow.`
  })
}

export function buildPlanReminderEmail(env: AppEnv, to: string, { stage, endsAt, ownerName, business, plan, free }: PlanReminderPayload): EmailMessage {
  const day = formatInZone(endsAt, business.timezone, { weekday: 'long', day: 'numeric', month: 'long' })
  const limit = (max: number | null, one: string, many: string) => max === null ? `unlimited ${many}` : `${max} ${max === 1 ? one : many}`
  const limits = `${limit(free.bookings, 'booking', 'bookings')} a month, ${limit(free.services, 'service', 'services')} and ${limit(free.staff, 'staff calendar', 'staff calendars')}`
  const price = (months: number) => formatMoney(planPrice(plan.priceMinor, months), plan.currency)
  const hasEnded = stage === 'ended'
  const subject = hasEnded ? `Your ${plan.name} plan has ended` : `Your ${plan.name} plan ends ${stage === 'tomorrow' ? 'within a day' : `on ${day}`}`
  const status = hasEnded
    ? `The ${plan.name} plan of ${business.name} ended on ${day}. You are now on Free: ${limits}.`
    : `The ${plan.name} plan of ${business.name} ends on ${day}. After that you move to Free: ${limits}.`
  return compose(env, to, `${subject}: ${business.name}`, {
    preview: hasEnded ? 'Renew to get your limits back.' : 'Renew now and keep the days you have left.',
    heading: subject,
    paragraphs: [
      greeting(ownerName), status,
      `Renew for ${price(1)} a month, or pay ${price(12)} for a year and get ${YEAR_FREE_MONTHS} months free.${hasEnded ? '' : ' The days you have left are kept.'}`,
      'Your bookings, customers and services are kept either way.'
    ],
    button: { label: `Renew ${plan.name}`, url: `${env.appUrl}/dashboard/billing?business=${encodeURIComponent(business.slug)}&renew=${plan.id}` },
    footer: `You receive this because you own ${business.name} on BookFlow. Plans do not renew by themselves.`
  })
}
