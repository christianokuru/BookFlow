import { eq } from 'drizzle-orm'
import type { z } from 'zod'
import type { bankAccountInput } from '../../../shared/schemas/payment'
import type { BankDto, PayoutAccountDto } from '../../../shared/types/api'
import type { Executor } from '../../db/client'
import { businesses, memberships, payoutAccounts, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { enforceLimit } from '../../lib/rate-limit'
import { getEffectivePlan } from '../billing/limits'
import { sendPayoutChangedEmail } from '../notifications/auth-email'
import { findGateway, requireGateway } from '../payments/providers'

type BankAccountInput = z.output<typeof bankAccountInput>
interface PayingBusiness { id: string, currency: string }

/** The account a business is paid out to by the current gateway, if it can take online payments now. */
export async function findPayoutAccount(ctx: AppContext, business: PayingBusiness, db: Executor = ctx.db) {
  const gateway = findGateway(ctx.env)
  if (!gateway?.payoutCurrencies.includes(business.currency)) return null
  const [account] = await db.select().from(payoutAccounts).where(eq(payoutAccounts.businessId, business.id))
  return account?.provider === gateway.name ? account : null
}

export const acceptsOnlinePayment = async (ctx: AppContext, business: PayingBusiness) => !!await findPayoutAccount(ctx, business)

async function loadBusiness(ctx: AppContext, businessId: string) {
  const [business] = await ctx.db.select().from(businesses).where(eq(businesses.id, businessId))
  if (!business) throw notFound('Business')
  return business
}

function unavailableReason(ctx: AppContext, currency: string): PayoutAccountDto['unavailable'] {
  const gateway = findGateway(ctx.env)
  if (!gateway) return 'not_configured'
  return gateway.payoutCurrencies.includes(currency) ? null : 'currency'
}

export async function getPayoutAccount(ctx: AppContext, businessId: string): Promise<PayoutAccountDto> {
  const business = await loadBusiness(ctx, businessId)
  const [account, plan] = await Promise.all([findPayoutAccount(ctx, business), getEffectivePlan(ctx.db, businessId)])
  return {
    unavailable: unavailableReason(ctx, business.currency),
    onlineFeeMinor: plan.onlineFeeMinor,
    account: account && {
      bankName: account.bankName, accountName: account.accountName, accountLast4: account.accountLast4, connectedAt: account.updatedAt.toISOString()
    }
  }
}

export const listBanks = (ctx: AppContext): Promise<BankDto[]> => requireGateway(ctx.env).listBanks()

/** Name lookups reveal who owns an account, so they cannot be made in bulk. */
export async function resolveBankAccount(ctx: AppContext, userId: string, input: BankAccountInput): Promise<{ accountName: string }> {
  await enforceLimit(ctx.db, 'bank-resolve', userId, 20, 3600)
  return requireGateway(ctx.env).resolveAccount(input)
}

export async function savePayoutAccount(ctx: AppContext, member: { businessId: string, userId: string }, input: BankAccountInput): Promise<PayoutAccountDto> {
  const { businessId, userId } = member
  const gateway = requireGateway(ctx.env)
  const business = await loadBusiness(ctx, businessId)
  if (!gateway.payoutCurrencies.includes(business.currency)) throw new AppError('CONFLICT', `Online payment is not available in ${business.currency} yet.`)

  // Looked up again: the name shown in the browser proves nothing.
  const { accountName } = await resolveBankAccount(ctx, userId, input)
  const bankName = (await gateway.listBanks()).find(bank => bank.code === input.bankCode)?.name
  if (!bankName) throw new AppError('VALIDATION_FAILED', 'Choose your bank.', { bankCode: 'Choose your bank.' })

  const current = await findPayoutAccount(ctx, business)
  const { code } = await gateway.saveSubaccount({ ...input, businessName: business.name, email: business.email }, current?.subaccountCode)
  const values = { provider: gateway.name, subaccountCode: code, bankName, accountName, accountLast4: input.accountNumber.slice(-4) }
  await ctx.db.insert(payoutAccounts).values({ businessId, ...values })
    .onConflictDoUpdate({ target: payoutAccounts.businessId, set: { ...values, updatedAt: new Date() } })
  announce(ctx, business, `Online payments for ${business.name} are now paid out to ${accountName}, ${bankName}, account ending in ${values.accountLast4}.`)
  return getPayoutAccount(ctx, businessId)
}

/** Stops online payments. Money already paid is still settled to the account. */
export async function removePayoutAccount(ctx: AppContext, businessId: string): Promise<PayoutAccountDto> {
  const business = await loadBusiness(ctx, businessId)
  const [removed] = await ctx.db.delete(payoutAccounts).where(eq(payoutAccounts.businessId, businessId)).returning()
  if (removed) announce(ctx, business, `Online payments for ${business.name} were switched off. Customers pay you directly again.`)
  return getPayoutAccount(ctx, businessId)
}

/** Changing where money goes is what someone with a stolen session would do, so every owner hears about it. */
function announce(ctx: AppContext, business: { id: string, name: string }, change: string): void {
  ctx.defer(async () => {
    const owners = await ctx.db.select({ email: user.email, role: memberships.role }).from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId)).where(eq(memberships.businessId, business.id))
    await Promise.all(owners.filter(({ role }) => role === 'owner').map(({ email }) =>
      sendPayoutChangedEmail(ctx, { businessId: business.id, businessName: business.name, to: email, change })))
  })
}
