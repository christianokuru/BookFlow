import { and, asc, eq, ne, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { staffInput, updateStaffInput } from '../../../shared/schemas/business'
import type { StaffDto } from '../../../shared/types/api'
import type { Executor } from '../../db/client'
import { bookings, staffMembers } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, getPgError, notFound } from '../../lib/errors'
import { assertWithinLimit } from '../billing/limits'
import { lockBusiness } from '../business/lock'

function toStaffDto(row: typeof staffMembers.$inferSelect): StaffDto {
  const { id, name, title, isActive, userId } = row
  return { id, name, title, isActive, userId }
}

const ownStaff = (businessId: string, staffId: string) => and(eq(staffMembers.businessId, businessId), eq(staffMembers.id, staffId))

async function getStaff(tx: Executor, businessId: string, staffId: string) {
  const [row] = await tx.select().from(staffMembers).where(ownStaff(businessId, staffId))
  if (!row) throw notFound('Staff member')
  return row
}

/** Bookings need a calendar to land on. The caller holds the business lock, so two removals cannot both pass. */
async function assertAnotherIsActive(tx: Executor, businessId: string, staffId: string) {
  const [other] = await tx.select({ id: staffMembers.id }).from(staffMembers)
    .where(and(eq(staffMembers.businessId, businessId), eq(staffMembers.isActive, true), ne(staffMembers.id, staffId)))
    .limit(1)
  if (!other) throw new AppError('CONFLICT', 'Keep at least one active staff member so customers can book.')
}

export async function listStaff(ctx: AppContext, businessId: string): Promise<StaffDto[]> {
  const rows = await ctx.db.select().from(staffMembers).where(eq(staffMembers.businessId, businessId))
    .orderBy(asc(staffMembers.sortOrder), asc(staffMembers.createdAt))
  return rows.map(toStaffDto)
}

export async function createStaff(ctx: AppContext, businessId: string, input: z.output<typeof staffInput>): Promise<StaffDto> {
  return ctx.db.transaction(async (tx) => {
    await assertWithinLimit(tx, businessId, 'staff')
    const [last] = await tx.select({ next: sql<number>`coalesce(max(${staffMembers.sortOrder}) + 1, 0)` }).from(staffMembers)
      .where(eq(staffMembers.businessId, businessId))
    const [created] = await tx.insert(staffMembers).values({ ...input, businessId, sortOrder: last!.next }).returning()
    return toStaffDto(created!)
  })
}

export async function updateStaff(
  ctx: AppContext, businessId: string, staffId: string, input: z.output<typeof updateStaffInput>
): Promise<StaffDto> {
  return ctx.db.transaction(async (tx) => {
    await lockBusiness(tx, businessId)
    const current = await getStaff(tx, businessId, staffId)
    if (input.isActive === true && !current.isActive) await assertWithinLimit(tx, businessId, 'staff')
    if (input.isActive === false && current.isActive) await assertAnotherIsActive(tx, businessId, staffId)
    const [updated] = await tx.update(staffMembers).set({ ...input, updatedAt: new Date() }).where(ownStaff(businessId, staffId)).returning()
    return toStaffDto(updated!)
  })
}

const hasBookings = () => new AppError('CONFLICT', 'This staff member has bookings. Deactivate them instead.')

export async function deleteStaff(ctx: AppContext, businessId: string, staffId: string) {
  await ctx.db.transaction(async (tx) => {
    await lockBusiness(tx, businessId)
    const current = await getStaff(tx, businessId, staffId)
    const [booking] = await tx.select({ id: bookings.id }).from(bookings)
      .where(and(eq(bookings.businessId, businessId), eq(bookings.staffId, staffId))).limit(1)
    if (booking) throw hasBookings()
    if (current.isActive) await assertAnotherIsActive(tx, businessId, staffId)
    await tx.delete(staffMembers).where(ownStaff(businessId, staffId))
  }).catch((error) => {
    // A booking made between the check and the delete is caught by its foreign key.
    if (getPgError(error)?.constraint === 'bookings_staff_fk') throw hasBookings()
    throw error
  })
}
