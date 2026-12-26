import { createHmac } from 'node:crypto'
import { and, eq, inArray, isNull, or } from 'drizzle-orm'
import { z } from 'zod'
import type { EmailStatus } from '../../../shared/utils/constants'
import { emailNotifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { safeEqual } from '../../lib/crypto'

const TOLERANCE_SECONDS = 5 * 60

export interface SvixHeaders { id?: string, timestamp?: string, signature?: string }

/** Svix scheme used by Resend: HMAC-SHA256 over `id.timestamp.body`; the header may list several signatures. */
export function verifySvixSignature(rawBody: string, headers: SvixHeaders, secret: string, now = Date.now()): boolean {
  const { id, timestamp, signature } = headers
  if (!id || !timestamp || !signature || !/^\d+$/.test(timestamp)) return false
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  if (!key.length) return false
  const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest('base64')
  return signature.split(' ').some((entry) => {
    const [version, value] = entry.split(',')
    return version === 'v1' && !!value && safeEqual(value, expected)
  })
}

/**
 * Which stored statuses an event may replace. Events arrive in any order, so a late
 * "delivered" must not hide a bounce, complaint or failure.
 */
const TRANSITIONS: Record<string, { to: EmailStatus, from: EmailStatus[] }> = {
  'email.delivered': { to: 'delivered', from: ['queued', 'sending', 'sent'] },
  'email.bounced': { to: 'bounced', from: ['queued', 'sending', 'sent', 'delivered'] },
  'email.complained': { to: 'complained', from: ['queued', 'sending', 'sent', 'delivered'] },
  'email.failed': { to: 'failed', from: ['queued', 'sending', 'sent'] },
  // Resend refused to send because this address bounced or complained before.
  'email.suppressed': { to: 'bounced', from: ['queued', 'sending', 'sent'] }
}

const eventSchema = z.object({
  type: z.string(),
  data: z.object({
    email_id: z.string(),
    tags: z.object({ notification_id: z.uuid().optional().catch(undefined) }).optional().catch(undefined),
    bounce: z.object({ message: z.string() }).optional().catch(undefined),
    failed: z.object({ reason: z.string() }).optional().catch(undefined),
    suppressed: z.object({ message: z.string() }).optional().catch(undefined)
  })
})

/** Applies a verified event. Unknown events and emails of other applications are ignored. */
export async function applyResendEvent({ db }: AppContext, body: unknown): Promise<void> {
  const parsed = eventSchema.safeParse(body)
  if (!parsed.success) return
  const { type, data } = parsed.data
  const transition = Object.hasOwn(TRANSITIONS, type) ? TRANSITIONS[type] : undefined
  if (!transition) return

  const tagged = data.tags?.notification_id
  const detail = data.bounce?.message ?? data.failed?.reason ?? data.suppressed?.message
  await db.update(emailNotifications)
    .set({ status: transition.to, providerMessageId: data.email_id, ...(detail && { lastError: detail.slice(0, 500) }) })
    .where(and(
      or(
        eq(emailNotifications.providerMessageId, data.email_id),
        // The event overtook our own bookkeeping: the provider id is not stored yet.
        tagged ? and(eq(emailNotifications.id, tagged), isNull(emailNotifications.providerMessageId)) : undefined
      ),
      inArray(emailNotifications.status, transition.from)
    ))
}
