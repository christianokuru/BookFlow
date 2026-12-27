import { and, eq } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { businesses, memberships, verifications } from '../../db/schema'

/**
 * Whether customers see the badge. Worked out on every read, so it cannot outlive what was checked:
 * it goes when the business takes another name or the person who proved who they are is no longer an owner.
 */
export async function hasBadge(db: Executor, businessId: string): Promise<boolean> {
  const rows = await db.select({ id: verifications.businessId }).from(verifications)
    .innerJoin(businesses, and(eq(businesses.id, verifications.businessId), eq(businesses.name, verifications.businessName)))
    .innerJoin(memberships, and(
      eq(memberships.businessId, verifications.businessId), eq(memberships.userId, verifications.submittedBy), eq(memberships.role, 'owner')
    ))
    .where(and(eq(verifications.businessId, businessId), eq(verifications.status, 'approved')))
  return rows.length > 0
}
