import { and, eq } from 'drizzle-orm'
import type { z } from 'zod'
import type { vendorPlanInput } from '../../../shared/schemas/admin'
import type { VendorDetailDto } from '../../../shared/types/api'
import { formatMoney } from '../../../shared/utils/money'
import { planPrice } from '../../../shared/utils/plans'
import { businesses, plans, subscriptionInvoices, subscriptions } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError } from '../../lib/errors'
import { activatePlan } from '../billing/activate'
import { lockBusiness } from '../business/lock'
import { listOwnerEmails } from '../business/owners'
import { sendAccountNotice, type AccountNotice } from '../notifications/auth-email'
import { logAction } from './log'
import { getVendor } from './vendors'

/** What an operator can do to a vendor. Each is logged with it, and the owners are told by email. */
interface Target { businessId: string, operatorId: string }

function tellOwners(ctx: AppContext, businessId: string, businessName: string, change: AccountNotice['change']) {
  ctx.defer(async () => {
    await Promise.all((await listOwnerEmails(ctx.db, businessId)).map(to => sendAccountNotice(ctx, { businessId, businessName, to, change })))
  })
}

/** Suspends with a reason, or lifts the suspension with null. */
export async function setSuspension(ctx: AppContext, { businessId, operatorId }: Target, reason: string | null): Promise<VendorDetailDto> {
  const { name } = await ctx.db.transaction(async (tx) => {
    const business = await lockBusiness(tx, businessId)
    if (!!business.suspendedAt === !!reason) throw new AppError('CONFLICT', reason ? 'This vendor is already suspended.' : 'This vendor is not suspended.')
    await tx.update(businesses).set({ suspendedAt: reason ? new Date() : null, suspendedReason: reason }).where(eq(businesses.id, businessId))
    await logAction(tx, { businessId, operatorId, action: reason ? 'suspended' : 'reinstated', note: reason })
    return business
  })
  tellOwners(ctx, businessId, name, reason ? { type: 'suspended', reason } : { type: 'reinstated' })
  return getVendor(ctx, businessId)
}

/** For money that arrived by transfer, a gift, or a correction. Moving to Free takes effect at once. */
export async function setPlan(ctx: AppContext, { businessId, operatorId }: Target, input: z.output<typeof vendorPlanInput>): Promise<VendorDetailDto> {
  const { planId, months } = input
  const { name, planName, until } = await ctx.db.transaction(async (tx) => {
    const business = await lockBusiness(tx, businessId)
    const [plan] = await tx.select().from(plans).where(eq(plans.id, planId))
    if (planId === 'free') {
      await tx.update(subscriptions).set({
        planId, status: 'active', currentPeriodStart: new Date(), currentPeriodEnd: null, requestedPlanId: null, requestedAt: null
      }).where(eq(subscriptions.businessId, businessId))
      await logAction(tx, { businessId, operatorId, action: 'plan_changed', note: 'Moved to Free' })
      return { name: business.name, planName: plan!.name, until: null }
    }
    const reference = input.payment === 'transfer' ? input.reference : null
    if (reference) {
      const [used] = await tx.select({ id: subscriptionInvoices.id }).from(subscriptionInvoices)
        .where(and(eq(subscriptionInvoices.reference, reference), eq(subscriptionInvoices.status, 'paid')))
      if (used) throw new AppError('CONFLICT', 'That reference has already been used.', { reference: 'Already used' })
    }
    const amountMinor = reference ? planPrice(plan!.priceMinor, months) : 0
    const until = await activatePlan(tx, { businessId, planId, months, amountMinor, currency: plan!.currency, reference })
    const terms = reference ? `${formatMoney(amountMinor, plan!.currency)} by transfer, ref ${reference}` : 'free of charge'
    await logAction(tx, { businessId, operatorId, action: 'plan_changed', note: `${plan!.name} for ${months} ${months === 1 ? 'month' : 'months'}, ${terms}` })
    return { name: business.name, planName: plan!.name, until }
  })
  tellOwners(ctx, businessId, name, { type: 'plan', planName, until })
  return getVendor(ctx, businessId)
}

export async function addNote(ctx: AppContext, { businessId, operatorId }: Target, body: string): Promise<VendorDetailDto> {
  await ctx.db.transaction(async (tx) => {
    await lockBusiness(tx, businessId)
    await logAction(tx, { businessId, operatorId, action: 'note', note: body })
  })
  return getVendor(ctx, businessId)
}
