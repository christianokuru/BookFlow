import type { AppEnv } from '../../lib/env'

export interface EmailAttachment { filename: string, contentType: string, content: string }

export interface EmailMessage {
  from: string
  to: string
  replyTo?: string
  subject: string
  html: string
  text: string
  /** Main action link. Only used for the development log. */
  link: string
  attachments?: EmailAttachment[]
}

export type SendResult =
  | { outcome: 'sent', messageId: string | null }
  | { outcome: 'retry' | 'failed', error: string }
  | { outcome: 'skipped', error: string | null }

interface SendOptions {
  /** Same key within 24 hours means Resend delivers at most once. */
  idempotencyKey: string
  /** Comes back in webhooks, which can arrive before we have stored the provider's id. */
  notificationId: string
  timeoutMs?: number
}

/** 409s that mean "the same request is still being processed", unlike other client errors. */
const RETRYABLE_CONFLICTS = new Set(['concurrent_idempotent_requests', 'resource_locked'])

/** Sends one email through the Resend REST API. Never throws. */
export async function sendEmail(env: AppEnv, message: EmailMessage, options: SendOptions): Promise<SendResult> {
  if (!env.resendApiKey) {
    if (!env.isDev) return { outcome: 'skipped', error: 'RESEND_API_KEY is not configured' }
    console.info(`[email] Not sent (no RESEND_API_KEY). To: ${message.to} | ${message.subject} | ${message.link}`)
    return { outcome: 'skipped', error: null }
  }

  try {
    const response = await fetch(`${env.resendBaseUrl}/emails`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.resendApiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': options.idempotencyKey
      },
      body: JSON.stringify({
        from: message.from,
        to: [message.to],
        reply_to: message.replyTo,
        subject: message.subject,
        html: message.html,
        text: message.text,
        attachments: message.attachments?.map(a => ({ filename: a.filename, content: a.content, content_type: a.contentType })),
        tags: [{ name: 'notification_id', value: options.notificationId }]
      }),
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000)
    })
    const body = await response.json().catch(() => null) as { id?: string, name?: string, message?: string } | null
    if (response.ok) return { outcome: 'sent', messageId: body?.id ?? null }

    const retry = response.status === 429 || response.status >= 500
      || (response.status === 409 && RETRYABLE_CONFLICTS.has(body?.name ?? ''))
    const detail = [body?.name, body?.message].filter(Boolean).join(': ')
    return { outcome: retry ? 'retry' : 'failed', error: `Resend ${response.status} ${detail}`.trim().slice(0, 500) }
  } catch (error) {
    const reason = error instanceof Error ? error.name : 'unknown'
    return { outcome: 'retry', error: `Could not reach Resend (${reason})` }
  }
}
