import { randomUUID } from 'node:crypto'
import type { recordPaymentInput } from '../../shared/schemas/payment'
import type { z } from 'zod'
import * as s from '../../server/db/schema'
import type { AppContext } from '../../server/lib/context'
import { createPaymentForBooking, getPaymentSummary } from '../../server/modules/payments/service'
import type { seedBusiness } from '../helpers/context'

export type Tenant = Awaited<ReturnType<typeof seedBusiness>>

/** Inserts a booking with its payment row directly, so these suites do not depend on the booking engine. */
export async function insertBooking(db: AppContext['db'], tenant: Tenant, overrides: Partial<typeof s.bookings.$inferInsert> = {}) {
  const { businessId, service } = tenant
  // A calendar per booking keeps fixtures clear of the overlap constraint.
  const [staff] = await db.insert(s.staffMembers).values({ businessId, name: 'Fixture', isActive: false }).returning()
  const key = randomUUID().slice(0, 8)
  const [customer] = await db.insert(s.customers).values({
    businessId, name: overrides.customerName ?? 'Bisi Customer', email: `bisi-${key}@test.local`, createdAt: overrides.createdAt
  }).returning()
  const startsAt = overrides.startsAt ?? new Date(Date.now() + 86_400_000)
  const endsAt = new Date(startsAt.getTime() + 3_600_000)
  const [booking] = await db.insert(s.bookings).values({
    businessId, reference: `BF-${key.toUpperCase()}`, serviceId: service.id, staffId: staff!.id, customerId: customer!.id,
    status: 'confirmed', source: 'public', startsAt, endsAt, busyUntil: endsAt, serviceName: service.name, durationMinutes: 60,
    bufferMinutes: 0, priceMinor: service.priceMinor, depositMinor: service.depositMinor, currency: 'NGN',
    customerName: customer!.name, customerEmail: customer!.email, ...overrides
  }).returning()
  await createPaymentForBooking(db, {
    businessId, bookingId: booking!.id, currency: booking!.currency, amountMinor: booking!.priceMinor, depositMinor: booking!.depositMinor
  })
  const payment = await getPaymentSummary(db, businessId, booking!.id)
  return { booking: booking!, customer: customer!, paymentId: payment!.id }
}

export const entry = (amountMinor: number, overrides: Partial<z.output<typeof recordPaymentInput>> = {}): z.output<typeof recordPaymentInput> => ({
  amountMinor, method: 'cash', reference: null, note: null, idempotencyKey: randomUUID(), ...overrides
})
