import { and, asc, eq, isNull, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { reorderServicesInput, serviceInput, updateServiceInput } from '../../../shared/schemas/service'
import type { ServiceDto } from '../../../shared/types/api'
import { activeDeposit } from '../../../shared/utils/payments'
import { services } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { assertWithinLimit } from '../billing/limits'
import { lockBusiness } from '../business/lock'
import { assertOwnImage, deleteImageIfUnused, mediaUrl, storeImage } from '../media/service'

function toServiceDto(row: typeof services.$inferSelect): ServiceDto {
  const { id, name, description, priceMinor, depositMinor, durationMinutes, bufferMinutes, imageAssetId, isActive } = row
  return {
    id, name, description, priceMinor, depositMinor: activeDeposit(depositMinor), durationMinutes, bufferMinutes, imageAssetId, isActive,
    imageUrl: mediaUrl(imageAssetId)
  }
}

const inBusiness = (businessId: string) => and(eq(services.businessId, businessId), isNull(services.deletedAt))
const inDisplayOrder = [asc(services.sortOrder), asc(services.createdAt)]

export async function listServices(ctx: AppContext, businessId: string): Promise<ServiceDto[]> {
  const rows = await ctx.db.select().from(services).where(inBusiness(businessId)).orderBy(...inDisplayOrder)
  return rows.map(toServiceDto)
}

export async function createService(ctx: AppContext, businessId: string, input: z.output<typeof serviceInput>): Promise<ServiceDto> {
  return ctx.db.transaction(async (tx) => {
    await assertWithinLimit(tx, businessId, 'services')
    if (input.imageAssetId) await assertOwnImage(tx, businessId, input.imageAssetId)
    const [last] = await tx.select({ next: sql<number>`coalesce(max(${services.sortOrder}) + 1, 0)` }).from(services).where(inBusiness(businessId))
    const [created] = await tx.insert(services).values({ ...input, businessId, sortOrder: last!.next }).returning()
    return toServiceDto(created!)
  })
}

export async function updateService(
  ctx: AppContext, businessId: string, serviceId: string, input: z.output<typeof updateServiceInput>
): Promise<ServiceDto> {
  return ctx.db.transaction(async (tx) => {
    const own = and(inBusiness(businessId), eq(services.id, serviceId))
    const [current] = await tx.select().from(services).where(own).for('no key update')
    if (!current) throw notFound('Service')

    const priceMinor = input.priceMinor ?? current.priceMinor
    const depositMinor = input.depositMinor ?? current.depositMinor
    if (depositMinor > priceMinor) {
      throw new AppError('VALIDATION_FAILED', 'Deposit cannot exceed the price.', { depositMinor: 'Deposit cannot exceed the price.' })
    }
    if (input.imageAssetId) await assertOwnImage(tx, businessId, input.imageAssetId)

    const [updated] = await tx.update(services).set({ ...input, updatedAt: new Date() }).where(own).returning()
    if (updated!.imageAssetId !== current.imageAssetId) await deleteImageIfUnused(tx, businessId, current.imageAssetId)
    return toServiceDto(updated!)
  })
}

/** Soft delete: existing bookings keep their reference, so only the image is really removed. */
export async function deleteService(ctx: AppContext, businessId: string, serviceId: string) {
  await ctx.db.transaction(async (tx) => {
    const own = and(inBusiness(businessId), eq(services.id, serviceId))
    const [current] = await tx.select({ imageAssetId: services.imageAssetId }).from(services).where(own).for('no key update')
    if (!current) throw notFound('Service')
    await tx.update(services).set({ deletedAt: new Date(), isActive: false, imageAssetId: null }).where(own)
    await deleteImageIfUnused(tx, businessId, current.imageAssetId)
  })
}

/** Services missing from `ids` (for example, added in another tab) keep their relative order at the end. */
export async function reorderServices(ctx: AppContext, businessId: string, { ids }: z.output<typeof reorderServicesInput>) {
  await ctx.db.transaction(async (tx) => {
    await lockBusiness(tx, businessId)
    const current = (await tx.select({ id: services.id }).from(services).where(inBusiness(businessId)).orderBy(...inDisplayOrder)).map(s => s.id)
    const requested = new Set(ids)
    if (requested.size !== ids.length) throw new AppError('VALIDATION_FAILED', 'Each service can appear once.')
    if (ids.some(id => !current.includes(id))) throw notFound('Service')
    const order = [...ids, ...current.filter(id => !requested.has(id))]
    await tx.update(services)
      .set({ sortOrder: sql`array_position(${sql.param(order)}::uuid[], ${services.id})` })
      .where(inBusiness(businessId))
  })
}

/** Uploads an image to attach to a service when its form is saved. */
export async function uploadServiceImage(ctx: AppContext, businessId: string, userId: string, bytes: Uint8Array | undefined) {
  const id = await ctx.db.transaction(tx => storeImage(tx, { businessId, userId, bytes }))
  return { id, url: `/media/${id}` }
}
