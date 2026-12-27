import { and, eq } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { memberships, user } from '../../db/schema'

export async function listOwnerEmails(db: Executor, businessId: string): Promise<string[]> {
  const rows = await db.select({ email: user.email }).from(memberships).innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.role, 'owner')))
  return rows.map(({ email }) => email)
}
