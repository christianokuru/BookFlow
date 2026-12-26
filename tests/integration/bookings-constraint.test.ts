import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { DateTime } from 'luxon'
import { afterAll, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { createPublicBooking } from '../../server/modules/bookings/create'
import { createTestContext, seedBusiness } from '../helpers/context'

// Blind the application to existing bookings: only the database can refuse a double booking now.
vi.mock('../../server/modules/availability/service', async importOriginal => ({
  ...await importOriginal<typeof import('../../server/modules/availability/service')>(),
  loadOccupancy: async () => ({ blocks: [], bookings: [] })
}))

const { ctx, db, close, flush } = createTestContext()
afterAll(async () => {
  await flush()
  await close()
})

it.each([1, 2, 3])('the database alone limits a slot to its %i staff', async (staffCount) => {
  const t = await seedBusiness(db, { planId: 'business' })
  for (let i = 1; i < staffCount; i++) await db.insert(s.staffMembers).values({ businessId: t.businessId, name: `Staff ${i}` })
  const startsAt = DateTime.now().setZone('Africa/Lagos').startOf('day').plus({ days: 1, hours: 10 }).toUTC().toISO()!
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => createPublicBooking(ctx, t.business.slug, {
    serviceId: t.service.id, staffId: null, startsAt, note: null, idempotencyKey: randomUUID(),
    customer: { name: 'Chioma Obi', email: `c-${randomUUID()}@test.local`, phone: '08031234567' }
  })))
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(staffCount)
  for (const r of results) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'SLOT_UNAVAILABLE' })
  const rows = await db.select().from(s.bookings).where(eq(s.bookings.businessId, t.businessId))
  expect(new Set(rows.map(r => r.staffId)).size).toBe(staffCount)
  expect(rows).toHaveLength(staffCount)
})
