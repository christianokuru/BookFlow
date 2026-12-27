import { and, eq, sql } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { businesses, memberships, verifications } from '../../db/schema'

/**
 * Whether customers see the badge, as a condition on a `businesses` row. Worked out on every read, so
 * it cannot outlive what was checked: it goes when the business takes another name, the person who
 * proved who they are is no longer an owner, or the business is suspended.
 */
export const showsBadge = sql<boolean>`(${businesses.suspendedAt} IS NULL AND EXISTS (
  SELECT 1 FROM ${verifications} JOIN ${memberships} ON ${memberships.businessId} = ${verifications.businessId}
    AND ${memberships.userId} = ${verifications.submittedBy} AND ${memberships.role} = 'owner'
  WHERE ${verifications.businessId} = ${businesses.id} AND ${verifications.businessName} = ${businesses.name}
    AND ${verifications.status} = 'approved'))`

export async function hasBadge(db: Executor, businessId: string): Promise<boolean> {
  const rows = await db.select({ id: businesses.id }).from(businesses).where(and(eq(businesses.id, businessId), showsBadge))
  return rows.length > 0
}
