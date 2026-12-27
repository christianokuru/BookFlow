import { randomUUID } from 'node:crypto'
import type { EmailTemplate } from '../../../shared/utils/constants'
import { emailNotifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError } from '../../lib/errors'
import { enforceLimit } from '../../lib/rate-limit'
import { sendEmail, type EmailMessage, type SendResult } from './resend'
import { buildAccountNoticeEmail, buildAuthEmail, buildInvitationEmail, buildPayoutChangedEmail, buildReviewRequestEmail, buildVerificationEmail } from './templates/account'

export interface AuthEmail {
  template: 'verify_email' | 'reset_password'
  to: string
  name: string
  /** Contains a live secret: never persist or log it outside local development. */
  url: string
}

export interface InvitationEmail {
  businessId: string
  to: string
  businessName: string
  inviterName: string
  role: 'admin' | 'staff'
  /** Contains the raw invitation token: same rules as `AuthEmail.url`. */
  url: string
}

export interface PayoutChangedEmail { businessId: string, businessName: string, to: string, change: string }

export interface VerificationEmail {
  businessId: string, businessName: string, to: string, decision: 'approve' | 'return' | 'refuse', note: string | null
}

/** Something BookFlow itself did to a business. */
export interface AccountNotice {
  businessId: string, businessName: string, to: string
  change: { type: 'suspended', reason: string } | { type: 'reinstated' } | { type: 'plan', planName: string, until: Date | null }
}

const RETRY_DELAYS_MS = [300, 1200]
/** Three tries must fit in the 30 seconds a Worker gets after responding. */
const TRY_TIMEOUT_MS = 8_000

export async function sendAuthEmail(ctx: AppContext, email: AuthEmail): Promise<void> {
  try {
    // Better Auth limits by IP; this stops many IPs from flooding one inbox.
    await enforceLimit(ctx.db, 'auth-email', `${email.template}:${email.to.toLowerCase()}`, 6, 3600)
  } catch (error) {
    // Silent to the caller, so it cannot be used to probe which addresses exist.
    if (error instanceof AppError && error.code === 'RATE_LIMITED') return console.warn('[email] recipient limit reached')
    throw error
  }
  return sendInline(ctx, email.template, null, buildAuthEmail(ctx.env, email))
}

export async function sendInvitationEmail(ctx: AppContext, input: InvitationEmail): Promise<void> {
  return sendInline(ctx, 'member_invitation', input.businessId, buildInvitationEmail(ctx.env, input))
}

export const sendPayoutChangedEmail = (ctx: AppContext, input: PayoutChangedEmail) =>
  sendInline(ctx, 'owner_payout_changed', input.businessId, buildPayoutChangedEmail(ctx.env, input))

export const sendVerificationEmail = (ctx: AppContext, input: VerificationEmail) =>
  sendInline(ctx, 'owner_verification', input.businessId, buildVerificationEmail(ctx.env, input))

export const sendAccountNotice = (ctx: AppContext, input: AccountNotice) =>
  sendInline(ctx, 'owner_account_notice', input.businessId, buildAccountNoticeEmail(ctx.env, input))

/** Not filed under the business: its email log would show the operator's address. */
export const sendReviewRequestEmail = (ctx: AppContext, input: { to: string, businessName: string }) =>
  sendInline(ctx, 'operator_verification', null, buildReviewRequestEmail(ctx.env, input))

/**
 * Account emails. Most carry secrets, so they bypass the outbox: sent straight away, retried briefly,
 * and recorded without their content. The user can always request a new one.
 */
async function sendInline(ctx: AppContext, template: EmailTemplate, businessId: string | null, message: EmailMessage): Promise<void> {
  const id = randomUUID()
  const dedupeKey = `${template}:${id}`
  let result: SendResult
  let attempts = 0
  do {
    if (attempts > 0) await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS_MS[attempts - 1]))
    result = await sendEmail(ctx.env, message, { idempotencyKey: dedupeKey, notificationId: id, timeoutMs: TRY_TIMEOUT_MS })
    attempts++
  } while (result.outcome === 'retry' && attempts <= RETRY_DELAYS_MS.length)

  if (result.outcome !== 'sent' && result.error) console.error(`[email] ${template} not sent:`, result.error)
  await ctx.db.insert(emailNotifications).values({
    id,
    businessId,
    template,
    recipient: message.to,
    dedupeKey,
    attempts,
    status: result.outcome === 'retry' ? 'failed' : result.outcome,
    ...(result.outcome === 'sent'
      ? { providerMessageId: result.messageId, sentAt: new Date() }
      : { lastError: result.error })
  })
}
