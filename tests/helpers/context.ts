import { randomUUID } from 'node:crypto'
import { createDb } from '../../server/db/client'
import * as s from '../../server/db/schema'
import type { AppContext } from '../../server/lib/context'

/** Service-level context against the throwaway database. Call `flush()` to await deferred work. */
export function createTestContext(envOverrides: Partial<AppContext['env']> = {}) {
  const databaseUrl = process.env.TEST_FILE_DATABASE_URL!
  const { db, close } = createDb(databaseUrl, 20)
  const pending: Promise<unknown>[] = []
  const ctx: AppContext = {
    db,
    env: {
      databaseUrl,
      appUrl: 'http://localhost:3000',
      authSecret: 'test-auth-secret-test-auth-secret-32',
      bookingLinkSecret: 'test-link-secret-test-link-secret-32',
      resendBaseUrl: 'http://127.0.0.1:9',
      paystackBaseUrl: 'http://127.0.0.1:9',
      emailFrom: 'BookFlow <bookings@test.local>',
      operatorEmails: [],
      isDev: true,
      ...envOverrides
    },
    defer: task => void pending.push(Promise.resolve().then(task))
  }
  return { ctx, db, close, flush: async () => { while (pending.length) await Promise.all(pending.splice(0)) } }
}

/** Inserts a ready-to-book tenant: Mon-Sun 09:00-17:00 Africa/Lagos, one staff, one service, free plan. */
export async function seedBusiness(db: AppContext['db'], overrides: {
  business?: Partial<typeof s.businesses.$inferInsert>
  settings?: Partial<typeof s.businessSettings.$inferInsert>
  service?: Partial<typeof s.services.$inferInsert>
  planId?: string
} = {}) {
  const key = randomUUID().slice(0, 8)
  const [owner] = await db.insert(s.user).values({ name: 'Ada Owner', email: `owner-${key}@test.local`, emailVerified: true }).returning()
  const [business] = await db.insert(s.businesses).values({
    name: 'Ada Beauty', slug: `ada-${key}`, category: 'beauty', email: `hello-${key}@test.local`, ...overrides.business
  }).returning()
  const businessId = business!.id
  await db.insert(s.businessSettings).values({ businessId, minNoticeMinutes: 0, ...overrides.settings })
  await db.insert(s.memberships).values({ businessId, userId: owner!.id, role: 'owner' })
  await db.insert(s.subscriptions).values({ businessId, planId: overrides.planId ?? 'free' })
  await db.insert(s.businessHours).values([1, 2, 3, 4, 5, 6, 7].map(weekday => ({ businessId, weekday, opensAt: 540, closesAt: 1020 })))
  const [staff] = await db.insert(s.staffMembers).values({ businessId, name: 'Ada', userId: owner!.id }).returning()
  const [service] = await db.insert(s.services).values({
    businessId, name: 'Bridal makeup', priceMinor: 5_000_000, depositMinor: 2_000_000, durationMinutes: 60, bufferMinutes: 0, ...overrides.service
  }).returning()
  return { owner: owner!, business: business!, businessId, staff: staff!, service: service! }
}
