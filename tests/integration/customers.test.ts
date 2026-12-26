import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, describe, expect, it } from 'vitest'
import { customerListQuery } from '../../shared/schemas/customer'
import type { BookingStatus } from '../../shared/utils/constants'
import * as s from '../../server/db/schema'
import {
  addCustomerNote, createCustomer, deleteCustomerNote, findOrCreateCustomer, getCustomer, listCustomers, updateCustomer
} from '../../server/modules/customers/service'
import { createTestContext, seedBusiness } from '../helpers/context'

const { ctx, db, close } = createTestContext()
afterAll(close)

type Seed = Awaited<ReturnType<typeof seedBusiness>>
const ownerOf = (seed: Seed) => ({ userId: seed.owner.id, role: 'owner' as const, name: 'Ada Owner' })
const query = (over = {}) => customerListQuery.parse(over)
const rows = (businessId: string) => db.select().from(s.customers).where(eq(s.customers.businessId, businessId))
const HOUR = 3_600_000

async function addBooking(seed: Seed, customerId: string, status: BookingStatus, hoursFromNow: number, paid?: { paid: number, refunded: number }) {
  const { businessId, service, staff } = seed
  const startsAt = new Date(Date.now() + hoursFromNow * HOUR)
  const endsAt = new Date(startsAt.getTime() + HOUR / 2)
  const [booking] = await db.insert(s.bookings).values({
    businessId, reference: `BF-${randomUUID()}`, serviceId: service.id, staffId: staff.id, customerId, status, source: 'dashboard',
    startsAt, endsAt, busyUntil: endsAt, serviceName: 'x', durationMinutes: 30, bufferMinutes: 0, priceMinor: 100, depositMinor: 0,
    currency: 'NGN', customerName: 'Chi'
  }).returning()
  if (paid) {
    await db.insert(s.payments).values({ businessId, bookingId: booking!.id, currency: 'NGN', amountMinor: 100, paidMinor: paid.paid, refundedMinor: paid.refunded })
  }
  return startsAt.toISOString()
}

describe('findOrCreateCustomer', () => {
  const chi = { name: 'Chi', email: 'chi@test.local', phone: '0803 123 4567' }

  it('matches by email regardless of case and never overwrites the record', async () => {
    const { businessId } = await seedBusiness(db)
    const first = await findOrCreateCustomer(db, businessId, chi)
    expect(await findOrCreateCustomer(db, businessId, { name: 'Someone Else', email: 'CHI@test.local', phone: '0900 000 0000' })).toEqual(first)
    expect(await rows(businessId)).toMatchObject([chi])
  })

  it('matches by phone in any format when there is no conflicting email', async () => {
    const { businessId } = await seedBusiness(db)
    const walkIn = await findOrCreateCustomer(db, businessId, { ...chi, email: null })
    expect(await findOrCreateCustomer(db, businessId, { ...chi, email: null, phone: '(0803) 123-4567' })).toEqual(walkIn)
    expect(await findOrCreateCustomer(db, businessId, { ...chi, email: null, phone: '+234 803 123 4567' })).toEqual(walkIn)
    expect(await findOrCreateCustomer(db, businessId, chi)).toEqual(walkIn)
    expect((await rows(businessId))[0]!.email).toBeNull()
  })

  it('keeps people who share a phone but not an email apart', async () => {
    const { businessId } = await seedBusiness(db)
    const first = await findOrCreateCustomer(db, businessId, chi)
    expect(await findOrCreateCustomer(db, businessId, { ...chi, email: 'sibling@test.local' })).not.toEqual(first)
  })

  it.each([
    ['email', { ...chi, phone: null }],
    ['phone', { ...chi, email: null }],
    ['both', chi]
  ])('creates one record for simultaneous first bookings (%s)', async (_name, input) => {
    const { businessId } = await seedBusiness(db)
    const results = await Promise.all(Array.from({ length: 12 }, () => db.transaction(tx => findOrCreateCustomer(tx, businessId, input))))
    expect(new Set(results.map(r => r.id)).size).toBe(1)
    expect(await rows(businessId)).toHaveLength(1)
  })

  it('never matches a customer of another business', async () => {
    const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
    const theirs = await findOrCreateCustomer(db, b.businessId, chi)
    expect(await findOrCreateCustomer(db, a.businessId, chi)).not.toEqual(theirs)
    expect(await findOrCreateCustomer(db, a.businessId, { ...chi, email: null })).not.toEqual(theirs)
  })
})

describe('listCustomers', () => {
  it('returns booking aggregates per customer', async () => {
    const seed = await seedBusiness(db)
    const add = (name: string) => createCustomer(ctx, seed.businessId, { name, email: `${name}@test.local`, phone: null }, ownerOf(seed))
    const busy = await add('busy')
    const idle = await add('Idle')
    const last = await addBooking(seed, busy.id, 'completed', -10)
    await addBooking(seed, busy.id, 'no_show', -20)
    await addBooking(seed, busy.id, 'cancelled', -5)
    await addBooking(seed, busy.id, 'confirmed', 10)

    const page = await listCustomers(ctx, seed.businessId, query({ sort: 'bookings' }))
    expect(page).toMatchObject({ total: 2, page: 1, pageSize: 20 })
    expect(page.items).toMatchObject([
      { id: busy.id, totalBookings: 4, completedBookings: 1, noShows: 1, lastBookingAt: last },
      { id: idle.id, totalBookings: 0, completedBookings: 0, noShows: 0, lastBookingAt: null }
    ])
    expect((await listCustomers(ctx, seed.businessId, query())).items.map(c => c.id)).toEqual([idle.id, busy.id])
    expect((await listCustomers(ctx, seed.businessId, query({ sort: 'name', page: 2, pageSize: 1 })))).toMatchObject({ total: 2, items: [{ id: idle.id }] })
  })

  it('searches name, email and phone, treating wildcards literally', async () => {
    const seed = await seedBusiness(db)
    await db.insert(s.customers).values([
      { businessId: seed.businessId, name: 'Amaka 100%', email: 'amaka_o@test.local' },
      { businessId: seed.businessId, name: 'Tunde \\ Co', phone: '0803 123 4567' }
    ])
    const names = async (search: string) => (await listCustomers(ctx, seed.businessId, query({ search, sort: 'name' }))).items.map(c => c.name)
    expect(await names('amaka')).toEqual(['Amaka 100%'])
    expect(await names('A_O@')).toEqual(['Amaka 100%'])
    expect(await names('%')).toEqual(['Amaka 100%'])
    expect(await names('_')).toEqual(['Amaka 100%'])
    expect(await names('\\')).toEqual(['Tunde \\ Co'])
    expect(await names('08031234')).toEqual(['Tunde \\ Co'])
    expect(await names('\' OR 1=1 --')).toEqual([])
  })
})

describe('customer details', () => {
  it('shows money only to roles that may read payments', async () => {
    const seed = await seedBusiness(db)
    const { id } = await createCustomer(ctx, seed.businessId, { name: 'Chi', email: null, phone: '08030000000' }, ownerOf(seed))
    await addBooking(seed, id, 'completed', -10, { paid: 100, refunded: 30 })
    const next = await addBooking(seed, id, 'pending', 5, { paid: 50, refunded: 0 })
    await addBooking(seed, id, 'cancelled', 2)
    expect(await getCustomer(ctx, seed.businessId, id, ownerOf(seed))).toMatchObject({ totalPaidMinor: 120, cancelledBookings: 1, nextBookingAt: next, notes: [] })
    expect((await getCustomer(ctx, seed.businessId, id, { userId: randomUUID(), role: 'staff' })).totalPaidMinor).toBeNull()
  })

  it('reports a duplicate email on the field', async () => {
    const seed = await seedBusiness(db)
    const owner = ownerOf(seed)
    const duplicate = { code: 'CONFLICT', fields: { email: expect.any(String) } }
    await createCustomer(ctx, seed.businessId, { name: 'Chi', email: 'chi@test.local', phone: null }, owner)
    await expect(createCustomer(ctx, seed.businessId, { name: 'Chi', email: 'chi@test.local', phone: null }, owner)).rejects.toMatchObject(duplicate)
    const other = await createCustomer(ctx, seed.businessId, { name: 'Obi', email: null, phone: '08030000000' }, owner)
    await expect(updateCustomer(ctx, seed.businessId, other.id, { name: 'Obi', email: 'chi@test.local', phone: null }, owner)).rejects.toMatchObject(duplicate)
    expect(await updateCustomer(ctx, seed.businessId, other.id, { name: 'Obi E', email: 'obi@test.local', phone: null }, owner))
      .toMatchObject({ name: 'Obi E', email: 'obi@test.local', phone: null })
  })
})

describe('notes', () => {
  it('can be deleted by their author or an admin only', async () => {
    const seed = await seedBusiness(db)
    const { businessId } = seed
    const [mate] = await db.insert(s.user).values({ name: 'Mate', email: `${randomUUID()}@test.local` }).returning()
    const staff = { userId: mate!.id, role: 'staff' as const, name: 'Mate' }
    const { id } = await createCustomer(ctx, businessId, { name: 'Chi', email: null, phone: '08030000000' }, ownerOf(seed))
    const byOwner = await addCustomerNote(ctx, businessId, id, 'Allergic to latex', ownerOf(seed))
    const byStaff = await addCustomerNote(ctx, businessId, id, 'Prefers mornings', staff)
    expect(byStaff).toMatchObject({ authorName: 'Mate', canDelete: true })
    expect((await getCustomer(ctx, businessId, id, staff)).notes).toMatchObject([
      { id: byStaff.id, canDelete: true }, { id: byOwner.id, authorName: 'Ada Owner', canDelete: false }
    ])
    await expect(deleteCustomerNote(ctx, businessId, id, byOwner.id, staff)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await deleteCustomerNote(ctx, businessId, id, byStaff.id, { userId: randomUUID(), role: 'admin' })
    await deleteCustomerNote(ctx, businessId, id, byOwner.id, ownerOf(seed))
    expect((await getCustomer(ctx, businessId, id, staff)).notes).toEqual([])
  })
})

it('isolates tenants', async () => {
  const [a, b] = [await seedBusiness(db), await seedBusiness(db)]
  const intruder = ownerOf(a)
  const theirs = await createCustomer(ctx, b.businessId, { name: 'Chi', email: 'chi@test.local', phone: null }, ownerOf(b))
  const note = await addCustomerNote(ctx, b.businessId, theirs.id, 'Private', ownerOf(b))
  const missing = { code: 'NOT_FOUND' }
  await expect(getCustomer(ctx, a.businessId, theirs.id, intruder)).rejects.toMatchObject(missing)
  await expect(updateCustomer(ctx, a.businessId, theirs.id, { name: 'Hacked', email: null, phone: '08030000000' }, intruder)).rejects.toMatchObject(missing)
  await expect(addCustomerNote(ctx, a.businessId, theirs.id, 'Hi', intruder)).rejects.toMatchObject(missing)
  await expect(deleteCustomerNote(ctx, a.businessId, theirs.id, note.id, intruder)).rejects.toMatchObject(missing)
  expect(await listCustomers(ctx, a.businessId, query({ search: 'chi' }))).toMatchObject({ total: 0, items: [] })
  expect(await getCustomer(ctx, b.businessId, theirs.id, ownerOf(b))).toMatchObject({ name: 'Chi', notes: [{ body: 'Private' }] })
})
