import type { AppEnv } from '../../../lib/env'
import type { AuthEmail, InvitationEmail, PayoutChangedEmail, VerificationEmail } from '../auth-email'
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
    button: { label: 'Review', url: `${env.appUrl}/admin` },
    footer: 'You receive this because you run BookFlow.'
  })
}
