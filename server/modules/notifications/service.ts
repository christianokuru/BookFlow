import { count, desc, eq } from 'drizzle-orm'
import type { NotificationDto, Page } from '../../../shared/types/api'
import { emailNotifications } from '../../db/schema'
import type { AppContext } from '../../lib/context'

type Row = Pick<typeof emailNotifications.$inferSelect, 'status' | 'lastError'>

/** Provider messages can mention the platform's own Resend account, so tenants get a plain explanation. */
function publicError({ status, lastError }: Row): string | null {
  if (!lastError) return null
  switch (status) {
    case 'bounced': return 'The address does not exist or refused the email.'
    case 'complained': return 'The recipient marked the email as spam.'
    case 'failed': return 'The email could not be sent.'
    case 'queued':
    case 'sending': return 'Sending is delayed. We will try again shortly.'
    case 'skipped': return lastError.startsWith('RESEND_') ? 'Email sending is not set up.' : lastError
    default: return null
  }
}

export async function listNotifications(ctx: AppContext, businessId: string, query: { page: number, pageSize: number }): Promise<Page<NotificationDto>> {
  const { page, pageSize } = query
  const own = eq(emailNotifications.businessId, businessId)
  const [rows, [totals]] = await Promise.all([
    ctx.db.select({
      id: emailNotifications.id,
      template: emailNotifications.template,
      recipient: emailNotifications.recipient,
      status: emailNotifications.status,
      attempts: emailNotifications.attempts,
      lastError: emailNotifications.lastError,
      bookingId: emailNotifications.bookingId,
      createdAt: emailNotifications.createdAt,
      sentAt: emailNotifications.sentAt
    }).from(emailNotifications).where(own)
      .orderBy(desc(emailNotifications.createdAt), desc(emailNotifications.id))
      .limit(pageSize).offset((page - 1) * pageSize),
    ctx.db.select({ total: count() }).from(emailNotifications).where(own)
  ])
  return {
    items: rows.map(row => ({
      ...row,
      lastError: publicError(row),
      createdAt: row.createdAt.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null
    })),
    total: totals?.total ?? 0,
    page,
    pageSize
  }
}
