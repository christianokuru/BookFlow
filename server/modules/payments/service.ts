import { and, count, desc, eq, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { paymentListQuery, recordPaymentInput } from '../../../shared/schemas/payment'
import type { Page, PaymentDetailDto, PaymentListItemDto, PaymentSummaryDto } from '../../../shared/types/api'
import type { BookingStatus } from '../../../shared/utils/constants'
import { derivePaymentStatus, outstandingBalance } from '../../../shared/utils/payments'
import type { Executor, Tx } from '../../db/client'
import { bookings, businesses, payments, paymentTransactions, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, notFound } from '../../lib/errors'
import { containsPattern } from '../../lib/search'
import { lockPayment, refreshPaymentTotals } from './ledger'

type Payment = typeof payments.$inferSelect
type ListQuery = z.output<typeof paymentListQuery>
/** Payments and refunds are recorded with the same fields. */
export type RecordInput = z.output<typeof recordPaymentInput>
export interface RecordCommand { businessId: string, userId: string, paymentId: string, input: RecordInput }

/** Browser clocks run a little fast; anything beyond this is a mistake. */
const CLOCK_SKEW_MS = 60_000

export async function createPaymentForBooking(
  tx: Executor,
  input: { businessId: string, bookingId: string, currency: string, amountMinor: number, depositMinor: number }
): Promise<void> {
  // A free service has nothing to collect, so it starts out as paid.
  await tx.insert(payments).values({ ...input, status: derivePaymentStatus(input.amountMinor, { paid: 0, refunded: 0 }) })
}

function toSummary(payment: Payment, bookingStatus: BookingStatus): PaymentSummaryDto {
  const { id, status, currency, amountMinor, depositMinor, paidMinor, refundedMinor } = payment
  return {
    id, status, currency, amountMinor, depositMinor, paidMinor, refundedMinor,
    // Nothing is owed for an appointment that will not take place.
    outstandingMinor: bookingStatus === 'cancelled' ? 0 : outstandingBalance(amountMinor, { paid: paidMinor, refunded: refundedMinor })
  }
}

export async function getPaymentSummary(db: Executor, businessId: string, bookingId: string): Promise<PaymentSummaryDto | null> {
  const [row] = await db
    .select({ payment: payments, bookingStatus: bookings.status })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(eq(payments.businessId, businessId), eq(payments.bookingId, bookingId)))
  return row ? toSummary(row.payment, row.bookingStatus) : null
}

export async function getPayment(db: Executor, businessId: string, paymentId: string): Promise<PaymentDetailDto> {
  const [row] = await db
    .select({ payment: payments, bookingStatus: bookings.status })
    .from(payments)
    .innerJoin(bookings, eq(bookings.id, payments.bookingId))
    .where(and(eq(payments.businessId, businessId), eq(payments.id, paymentId)))
  if (!row) throw notFound('Payment')

  const ledger = await db
    .select({ transaction: paymentTransactions, recordedByName: user.name })
    .from(paymentTransactions)
    .leftJoin(user, eq(user.id, paymentTransactions.recordedBy))
    .where(and(eq(paymentTransactions.businessId, businessId), eq(paymentTransactions.paymentId, paymentId)))
    .orderBy(desc(paymentTransactions.occurredAt), desc(paymentTransactions.createdAt))

  return {
    ...toSummary(row.payment, row.bookingStatus),
    bookingId: row.payment.bookingId,
    transactions: ledger.map(({ transaction: t, recordedByName }) => ({
      id: t.id, kind: t.kind, status: t.status, method: t.method, provider: t.provider, amountMinor: t.amountMinor,
      reference: t.reference, note: t.note, recordedByName, occurredAt: t.occurredAt.toISOString()
    }))
  }
}

/** Newest appointment first. `from` and `to` are appointment dates in the business timezone, inclusive. */
export async function listPayments(db: Executor, businessId: string, query: ListQuery): Promise<Page<PaymentListItemDto>> {
  const { page, pageSize, status, from, to, search } = query
  const filters: (SQL | undefined)[] = [eq(payments.businessId, businessId)]
  if (status) filters.push(eq(payments.status, status))
  if (from) filters.push(sql`${bookings.startsAt} >= ${from}::timestamp AT TIME ZONE ${businesses.timezone}`)
  if (to) filters.push(sql`${bookings.startsAt} < (${to}::timestamp + interval '1 day') AT TIME ZONE ${businesses.timezone}`)
  if (search) {
    const pattern = containsPattern(search)
    filters.push(sql`(${bookings.reference} ILIKE ${pattern} OR ${bookings.customerName} ILIKE ${pattern}
      OR ${bookings.customerEmail} ILIKE ${pattern} OR ${bookings.customerPhone} ILIKE ${pattern})`)
  }
  const where = and(...filters)

  const [rows, [totals]] = await Promise.all([
    db
      .select({
        payment: payments, bookingStatus: bookings.status, reference: bookings.reference,
        customerName: bookings.customerName, serviceName: bookings.serviceName, startsAt: bookings.startsAt
      })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .innerJoin(businesses, eq(businesses.id, payments.businessId))
      .where(where)
      .orderBy(desc(bookings.startsAt), desc(payments.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({ total: count() })
      .from(payments)
      .innerJoin(bookings, eq(bookings.id, payments.bookingId))
      .innerJoin(businesses, eq(businesses.id, payments.businessId))
      .where(where)
  ])

  return {
    items: rows.map(({ payment, bookingStatus, startsAt, ...booking }) => ({
      ...toSummary(payment, bookingStatus), ...booking, bookingStatus, bookingId: payment.bookingId, startsAt: startsAt.toISOString()
    })),
    total: totals?.total ?? 0, page, pageSize
  }
}

export const recordPayment = (ctx: AppContext, command: RecordCommand) =>
  record(ctx, command, 'payment', async (tx, payment) => {
    // FOR SHARE: the booking cannot be cancelled until this payment is committed.
    const [booking] = await tx.select({ status: bookings.status }).from(bookings).where(eq(bookings.id, payment.bookingId)).for('share')
    if (booking?.status === 'cancelled') throw new AppError('CONFLICT', 'This booking was cancelled, so it cannot take payments.')
    return {
      max: outstandingBalance(payment.amountMinor, { paid: payment.paidMinor, refunded: payment.refundedMinor }),
      exceeded: 'This is more than the outstanding balance.'
    }
  })

export const recordRefund = (ctx: AppContext, command: RecordCommand) =>
  record(ctx, command, 'refund', async (_tx, payment) => ({
    max: payment.paidMinor - payment.refundedMinor,
    exceeded: 'This is more than the customer has paid.'
  }))

/** Appends a manual entry to the ledger. The payment row lock makes the limit check race-free. */
async function record(
  ctx: AppContext,
  { businessId, userId, paymentId, input }: RecordCommand,
  kind: 'payment' | 'refund',
  getLimit: (tx: Tx, payment: Payment) => Promise<{ max: number, exceeded: string }>
): Promise<PaymentDetailDto> {
  const occurredAt = resolveOccurredAt(input.occurredAt)
  return ctx.db.transaction(async (tx) => {
    const payment = await lockPayment(tx, businessId, paymentId)

    const [replayed] = await tx
      .select()
      .from(paymentTransactions)
      .where(and(eq(paymentTransactions.businessId, businessId), eq(paymentTransactions.idempotencyKey, input.idempotencyKey)))
    if (replayed) {
      const isSameRequest = replayed.paymentId === paymentId && replayed.kind === kind && replayed.amountMinor === input.amountMinor
      if (!isSameRequest) throw new AppError('CONFLICT', 'This request was already used for a different entry.')
      return getPayment(tx, businessId, paymentId)
    }

    const { max, exceeded } = await getLimit(tx, payment)
    if (input.amountMinor > max) throw new AppError('VALIDATION_FAILED', exceeded, { amountMinor: exceeded })

    await tx.insert(paymentTransactions).values({
      businessId, paymentId, kind, status: 'succeeded', provider: 'manual', method: input.method, amountMinor: input.amountMinor,
      reference: input.reference, note: input.note, idempotencyKey: input.idempotencyKey, recordedBy: userId, occurredAt
    })
    await refreshPaymentTotals(tx, payment)
    return getPayment(tx, businessId, paymentId)
  })
}

function resolveOccurredAt(value: string | undefined): Date {
  const now = Date.now()
  const time = value ? Date.parse(value) : now
  if (time > now + CLOCK_SKEW_MS) {
    const message = 'The date cannot be in the future.'
    throw new AppError('VALIDATION_FAILED', message, { occurredAt: message })
  }
  return new Date(Math.min(time, now))
}
