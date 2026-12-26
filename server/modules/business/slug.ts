import { and, eq, ne, sql } from 'drizzle-orm'
import type { Executor, Tx } from '../../db/client'
import { businesses, businessSlugAliases } from '../../db/schema'
import { AppError } from '../../lib/errors'
import { enforceLimit } from '../../lib/rate-limit'

/** Matches a business by its booking link or by one it used before. */
export function ownsSlug(input: string) {
  const slug = input.toLowerCase()
  return sql`(${businesses.slug} = ${slug} OR ${businesses.id} =
    (SELECT ${businessSlugAliases.businessId} FROM ${businessSlugAliases} WHERE ${businessSlugAliases.slug} = ${slug}))`
}

/** A link another business used before still leads there. The unique constraint covers links in use. */
export async function assertSlugUnclaimed(db: Executor, slug: string, businessId?: string): Promise<void> {
  const [claimed] = await db.select({ slug: businessSlugAliases.slug }).from(businessSlugAliases)
    .where(and(eq(businessSlugAliases.slug, slug), businessId ? ne(businessSlugAliases.businessId, businessId) : undefined))
  if (claimed) throw new AppError('CONFLICT', 'That booking link is already taken.', { slug: 'Already taken' })
}

/** Keeps the old link working. Limited, because every change reserves another link for good. */
export async function retireSlug(tx: Tx, businessId: string, change: { from: string, to: string }): Promise<void> {
  await enforceLimit(tx, 'slug-change', businessId, 5, 30 * 24 * 3600).catch((error) => {
    if (!(error instanceof AppError)) throw error
    const message = 'You can change your booking link up to 5 times in 30 days.'
    throw new AppError('RATE_LIMITED', message, { slug: message })
  })
  await tx.delete(businessSlugAliases).where(and(eq(businessSlugAliases.slug, change.to), eq(businessSlugAliases.businessId, businessId)))
  await tx.insert(businessSlugAliases).values({ slug: change.from, businessId }).onConflictDoNothing()
}
