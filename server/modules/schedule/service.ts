import { and, asc, eq, gt, gte, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { blockedPeriodInput, exceptionInput, weeklyScheduleInput } from '../../../shared/schemas/business'
import type { BlockedPeriodDto, DayScheduleDto, ExceptionDto } from '../../../shared/types/api'
import type { Executor } from '../../db/client'
import { availabilityExceptions, blockedPeriods, businessBreaks, businesses, businessHours, staffMembers } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { notFound } from '../../lib/errors'
import { lockBusiness } from '../business/lock'

export async function getSchedule(db: Executor, businessId: string): Promise<DayScheduleDto[]> {
  const [hours, breaks] = await Promise.all([
    db.select().from(businessHours).where(eq(businessHours.businessId, businessId)).orderBy(asc(businessHours.weekday)),
    db.select().from(businessBreaks).where(eq(businessBreaks.businessId, businessId)).orderBy(asc(businessBreaks.startsAt))
  ])
  return hours.map(({ weekday, opensAt, closesAt }) => ({
    weekday,
    opensAt,
    closesAt,
    breaks: breaks.filter(b => b.weekday === weekday).map(({ startsAt, endsAt }) => ({ startsAt, endsAt }))
  }))
}

export async function replaceSchedule(
  ctx: AppContext, businessId: string, { days }: z.output<typeof weeklyScheduleInput>
): Promise<DayScheduleDto[]> {
  await ctx.db.transaction(async (tx) => {
    // Without the lock, two simultaneous saves would each delete the old rows and then collide or mix.
    await lockBusiness(tx, businessId)
    await tx.delete(businessBreaks).where(eq(businessBreaks.businessId, businessId))
    await tx.delete(businessHours).where(eq(businessHours.businessId, businessId))
    const hours = days.map(({ weekday, opensAt, closesAt }) => ({ businessId, weekday, opensAt, closesAt }))
    const breaks = days.flatMap(day => day.breaks.map(({ startsAt, endsAt }) => ({ businessId, weekday: day.weekday, startsAt, endsAt })))
    if (hours.length) await tx.insert(businessHours).values(hours)
    if (breaks.length) await tx.insert(businessBreaks).values(breaks)
  })
  return getSchedule(ctx.db, businessId)
}

function toExceptionDto(row: typeof availabilityExceptions.$inferSelect): ExceptionDto {
  const { id, date, kind, opensAt, closesAt, reason } = row
  return { id, date, kind, opensAt, closesAt, reason }
}

/** From today (business timezone) onwards. */
export async function listExceptions(ctx: AppContext, businessId: string): Promise<ExceptionDto[]> {
  const rows = await ctx.db
    .select({ exception: availabilityExceptions })
    .from(availabilityExceptions)
    .innerJoin(businesses, eq(businesses.id, availabilityExceptions.businessId))
    .where(and(
      eq(availabilityExceptions.businessId, businessId),
      gte(availabilityExceptions.date, sql`(now() AT TIME ZONE ${businesses.timezone})::date`)
    ))
    .orderBy(asc(availabilityExceptions.date))
  return rows.map(row => toExceptionDto(row.exception))
}

/** One override per date: saving the same date again replaces it. */
export async function saveException(ctx: AppContext, businessId: string, input: z.output<typeof exceptionInput>): Promise<ExceptionDto> {
  const override = {
    kind: input.kind,
    opensAt: input.kind === 'custom_hours' ? input.opensAt : null,
    closesAt: input.kind === 'custom_hours' ? input.closesAt : null,
    reason: input.reason
  }
  const [saved] = await ctx.db
    .insert(availabilityExceptions)
    .values({ businessId, date: input.date, ...override })
    .onConflictDoUpdate({ target: [availabilityExceptions.businessId, availabilityExceptions.date], set: override })
    .returning()
  return toExceptionDto(saved!)
}

export async function deleteException(ctx: AppContext, businessId: string, exceptionId: string) {
  const [deleted] = await ctx.db.delete(availabilityExceptions)
    .where(and(eq(availabilityExceptions.businessId, businessId), eq(availabilityExceptions.id, exceptionId)))
    .returning({ id: availabilityExceptions.id })
  if (!deleted) throw notFound('Date')
}

function toBlockedPeriodDto(row: typeof blockedPeriods.$inferSelect, staffName: string | null): BlockedPeriodDto {
  return {
    id: row.id,
    staffId: row.staffId,
    staffName,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    reason: row.reason
  }
}

/** Current and future periods; past ones no longer affect anything. */
export async function listBlockedPeriods(ctx: AppContext, businessId: string): Promise<BlockedPeriodDto[]> {
  const rows = await ctx.db
    .select({ period: blockedPeriods, staffName: staffMembers.name })
    .from(blockedPeriods)
    .leftJoin(staffMembers, and(eq(staffMembers.businessId, blockedPeriods.businessId), eq(staffMembers.id, blockedPeriods.staffId)))
    .where(and(eq(blockedPeriods.businessId, businessId), gt(blockedPeriods.endsAt, sql`now()`)))
    .orderBy(asc(blockedPeriods.startsAt))
  return rows.map(row => toBlockedPeriodDto(row.period, row.staffName))
}

export async function createBlockedPeriod(
  ctx: AppContext, businessId: string, input: z.output<typeof blockedPeriodInput>
): Promise<BlockedPeriodDto> {
  let staffName: string | null = null
  if (input.staffId) {
    const [staff] = await ctx.db.select({ name: staffMembers.name }).from(staffMembers)
      .where(and(eq(staffMembers.businessId, businessId), eq(staffMembers.id, input.staffId)))
    if (!staff) throw notFound('Staff member')
    staffName = staff.name
  }
  const [created] = await ctx.db.insert(blockedPeriods).values({
    businessId,
    staffId: input.staffId,
    startsAt: new Date(input.startsAt),
    endsAt: new Date(input.endsAt),
    reason: input.reason
  }).returning()
  return toBlockedPeriodDto(created!, staffName)
}

export async function deleteBlockedPeriod(ctx: AppContext, businessId: string, periodId: string) {
  const [deleted] = await ctx.db.delete(blockedPeriods)
    .where(and(eq(blockedPeriods.businessId, businessId), eq(blockedPeriods.id, periodId)))
    .returning({ id: blockedPeriods.id })
  if (!deleted) throw notFound('Blocked period')
}
