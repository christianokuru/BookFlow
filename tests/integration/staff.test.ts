import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import * as s from '../../server/db/schema'
import { createStaff, deleteStaff, listStaff, updateStaff } from '../../server/modules/staff/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

const person = (name: string) => ({ name, title: null, isActive: true })

async function addBooking({ businessId, service, staff }: Awaited<ReturnType<typeof seedBusiness>>) {
  const [customer] = await db.insert(s.customers).values({ businessId, name: 'Chi', phone: '08030000000' }).returning()
  const endsAt = new Date('2030-01-07T10:00:00Z')
  await db.insert(s.bookings).values({
    businessId, reference: `BF-${randomUUID()}`, serviceId: service.id, staffId: staff.id, customerId: customer!.id, status: 'cancelled',
    source: 'dashboard', startsAt: new Date('2030-01-07T09:00:00Z'), endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 60,
    bufferMinutes: 0, priceMinor: 0, depositMinor: 0, currency: 'NGN', customerName: 'Chi'
  })
}

describe('plan limit', () => {
  it('applies to creation and to reactivation', async () => {
    const { businessId, staff } = await seedBusiness(db, { planId: 'starter' }) // 2 active staff
    const second = await createStaff(ctx, businessId, person('Bisi'))
    await expect(createStaff(ctx, businessId, person('Chidi'))).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    await updateStaff(ctx, businessId, second.id, { isActive: false })
    await createStaff(ctx, businessId, person('Chidi'))
    await expect(updateStaff(ctx, businessId, second.id, { isActive: true })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
    // Editing an already active member never needs a free seat.
    expect(await updateStaff(ctx, businessId, staff.id, { isActive: true, title: 'Lead' })).toMatchObject({ name: 'Ada', title: 'Lead' })
  })
})

describe('last active staff member', () => {
  it('can be neither deactivated nor deleted', async () => {
    const { businessId, staff } = await seedBusiness(db)
    await expect(updateStaff(ctx, businessId, staff.id, { isActive: false })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(deleteStaff(ctx, businessId, staff.id)).rejects.toMatchObject({ code: 'CONFLICT' })
  })

  it('survives two simultaneous deactivations', async () => {
    const { businessId, staff } = await seedBusiness(db, { planId: 'business' })
    const second = await createStaff(ctx, businessId, person('Bisi'))
    const results = await Promise.allSettled([staff.id, second.id].map(id => updateStaff(ctx, businessId, id, { isActive: false })))
    expect(results.map(r => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect((await listStaff(ctx, businessId)).filter(m => m.isActive)).toHaveLength(1)
  })
})

describe('deleteStaff', () => {
  it('refuses while there are bookings, whatever their status', async () => {
    const seed = await seedBusiness(db, { planId: 'business' })
    const spare = await createStaff(ctx, seed.businessId, person('Bisi'))
    await addBooking(seed)
    await expect(deleteStaff(ctx, seed.businessId, seed.staff.id)).rejects.toMatchObject({ code: 'CONFLICT', message: expect.stringContaining('Deactivate') })
    await deleteStaff(ctx, seed.businessId, spare.id)
    expect((await listStaff(ctx, seed.businessId)).map(m => m.id)).toEqual([seed.staff.id])
  })
})

it('isolates tenants', async () => {
  const [a, b] = [await seedBusiness(db, { planId: 'business' }), await seedBusiness(db, { planId: 'business' })]
  await createStaff(ctx, b.businessId, person('Bisi'))
  await expect(updateStaff(ctx, a.businessId, b.staff.id, { name: 'Hacked' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  await expect(deleteStaff(ctx, a.businessId, b.staff.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  expect((await listStaff(ctx, a.businessId)).map(m => m.id)).toEqual([a.staff.id])
  expect(await db.select().from(s.staffMembers).where(eq(s.staffMembers.id, b.staff.id))).toMatchObject([{ name: 'Ada' }])
})
