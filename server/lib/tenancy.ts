import { and, eq } from 'drizzle-orm'
import type { Executor } from '../db/client'
import { memberships } from '../db/schema'

export async function resolveMembership(db: Executor, businessId: string, userId: string) {
  const [row] = await db
    .select({ id: memberships.id, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.businessId, businessId), eq(memberships.userId, userId)))
    .limit(1)
  return row ?? null
}
