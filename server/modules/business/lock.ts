import { eq } from 'drizzle-orm'
import type { Executor } from '../../db/client'
import { businesses } from '../../db/schema'
import { notFound } from '../../lib/errors'

/**
 * Serialises check-then-write operations of one tenant. `NO KEY UPDATE` does not block
 * bookings and other child inserts, which only need a key-share lock on this row.
 */
export async function lockBusiness(tx: Executor, businessId: string) {
  const [business] = await tx.select().from(businesses).where(eq(businesses.id, businessId)).for('no key update')
  if (!business) throw notFound('Business')
  return business
}
