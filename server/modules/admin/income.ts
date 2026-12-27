import { and, desc, eq, sql, type SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { adminPaymentsQuery } from '../../../shared/schemas/admin'
import type { AdminPaymentDto, Page } from '../../../shared/types/api'
import { PLATFORM, type PlanId } from '../../../shared/utils/constants'
import type { Executor } from '../../db/client'
import { businesses, checkouts, subscriptionInvoices } from '../../db/schema'

/**
 * Money BookFlow itself has received: plans (paid online or by transfer), badges and its fee on
 * booking payments. What customers pay to vendors is not BookFlow's income.
 */
const received = sql`(
  SELECT ${subscriptionInvoices.id} AS id, ${subscriptionInvoices.createdAt} AS at, ${subscriptionInvoices.businessId} AS business_id,
    'plan' AS kind, ${subscriptionInvoices.planId} AS plan_id, ${subscriptionInvoices.amountMinor} AS amount_minor,
    ${subscriptionInvoices.currency} AS currency, ${subscriptionInvoices.reference} AS reference,
    COALESCE(${checkouts.provider}::text, 'transfer') AS source, COALESCE(${checkouts.isTest}, false) AS is_test
  FROM ${subscriptionInvoices} LEFT JOIN ${checkouts}
    ON ${checkouts.reference} = ${subscriptionInvoices.reference} AND ${checkouts.businessId} = ${subscriptionInvoices.businessId}
  WHERE ${subscriptionInvoices.status} = 'paid'
  UNION ALL
  SELECT ${checkouts.id}, ${checkouts.paidAt}, ${checkouts.businessId},
    CASE ${checkouts.purpose} WHEN 'verification' THEN 'badge' ELSE 'booking_fee' END, NULL,
    CASE ${checkouts.purpose} WHEN 'verification' THEN ${checkouts.amountMinor} ELSE ${checkouts.platformFeeMinor} END,
    ${checkouts.currency}, ${checkouts.reference}, ${checkouts.provider}::text, ${checkouts.isTest}
  FROM ${checkouts}
  WHERE ${checkouts.status} = 'paid' AND (${checkouts.purpose} = 'verification' OR (${checkouts.purpose} = 'booking' AND ${checkouts.platformFeeMinor} > 0))
) AS entry`

/** Vendors who went to pay and never finished: the latest attempt for each thing they have not bought since. */
const unfinished = sql`(
  SELECT DISTINCT ON (${checkouts.businessId}, ${checkouts.purpose}) ${checkouts.id} AS id, ${checkouts.createdAt} AS at,
    ${checkouts.businessId} AS business_id, CASE ${checkouts.purpose} WHEN 'verification' THEN 'badge' ELSE 'plan' END AS kind,
    ${checkouts.planId} AS plan_id, ${checkouts.amountMinor} AS amount_minor, ${checkouts.currency} AS currency,
    ${checkouts.reference} AS reference, ${checkouts.provider}::text AS source, ${checkouts.isTest} AS is_test
  FROM ${checkouts}
  WHERE ${checkouts.status} = 'open' AND ${checkouts.purpose} <> 'booking'
    AND ${checkouts.createdAt} BETWEEN now() - interval '30 days' AND now() - interval '30 minutes'
    AND NOT EXISTS (SELECT 1 FROM ${checkouts} AS later WHERE later.business_id = ${checkouts.businessId}
      AND later.purpose = ${checkouts.purpose} AND later.status = 'paid' AND later.paid_at > ${checkouts.createdAt})
    AND NOT EXISTS (SELECT 1 FROM ${subscriptionInvoices} WHERE ${checkouts.purpose} = 'subscription'
      AND ${subscriptionInvoices.businessId} = ${checkouts.businessId} AND ${subscriptionInvoices.createdAt} > ${checkouts.createdAt})
  ORDER BY ${checkouts.businessId}, ${checkouts.purpose}, ${checkouts.createdAt} DESC
) AS entry`

const amount = sql`entry.amount_minor`
const total = sql`count(*)`.mapWith(Number)

export async function listAdminPayments(
  db: Executor, { page, pageSize, status, businessId }: z.output<typeof adminPaymentsQuery> & { businessId?: string }
): Promise<Page<AdminPaymentDto>> {
  const source = status === 'paid' ? received : unfinished
  const where = businessId ? sql`entry.business_id = ${businessId}` : undefined
  const rows = await db.select({
    id: sql<string>`entry.id`,
    at: sql`entry.at`.mapWith(checkouts.createdAt),
    kind: sql<AdminPaymentDto['kind']>`entry.kind`,
    planId: sql<PlanId | null>`entry.plan_id`,
    amountMinor: amount.mapWith(Number),
    currency: sql<string>`entry.currency`,
    reference: sql<string | null>`entry.reference`,
    source: sql<AdminPaymentDto['source']>`entry.source`,
    isTest: sql<boolean>`entry.is_test`,
    vendor: { id: businesses.id, name: businesses.name, slug: businesses.slug, phone: businesses.phone, timezone: businesses.timezone }
  }).from(source).innerJoin(businesses, eq(businesses.id, sql`entry.business_id`)).where(where)
    .orderBy(desc(sql`entry.at`), sql`entry.id`).limit(pageSize).offset((page - 1) * pageSize)
  const [totals] = await db.select({ total }).from(source).where(where)
  return { items: rows.map(row => ({ ...row, at: row.at.toISOString() })), total: totals!.total, page, pageSize }
}

const inBooks = and(sql`NOT entry.is_test`, sql`entry.currency = ${PLATFORM.currency}`)
const sum = (filter: SQL | undefined) => sql`COALESCE(SUM(${amount}) FILTER (WHERE ${filter}), 0)`.mapWith(Number)

/** Test payments are counted apart: they are not money. */
export async function sumIncome(db: Executor, range: { previousStart: Date, start: Date }) {
  const start = sql`${range.start.toISOString()}::timestamptz`
  const [row] = await db.select({
    incomeMinor: sum(and(inBooks, sql`entry.at >= ${start}`)),
    previousIncomeMinor: sum(and(inBooks, sql`entry.at >= ${range.previousStart.toISOString()}::timestamptz AND entry.at < ${start}`)),
    allIncomeMinor: sum(inBooks),
    testIncomeMinor: sum(sql`entry.is_test`)
  }).from(received)
  return row!
}

export const incomeByDay = (db: Executor, start: Date) => {
  const date = sql<string>`to_char(entry.at AT TIME ZONE ${sql.raw(`'${PLATFORM.timezone}'`)}, 'YYYY-MM-DD')`
  return db.select({ date, value: sum(inBooks) }).from(received).where(sql`entry.at >= ${start.toISOString()}::timestamptz`).groupBy(sql`1`)
}

export async function sumPaidBy(db: Executor, businessId: string): Promise<number> {
  const [row] = await db.select({ value: sum(inBooks) }).from(received).where(sql`entry.business_id = ${businessId}`)
  return row!.value
}

export async function countUnfinished(db: Executor): Promise<number> {
  const [row] = await db.select({ total }).from(unfinished)
  return row!.total
}
