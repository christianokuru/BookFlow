import { and, asc, count, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm'
import type { z } from 'zod'
import type { customerInput, customerListQuery } from '../../../shared/schemas/customer'
import type { CustomerDetailDto, CustomerListItemDto, CustomerNoteDto, Page } from '../../../shared/types/api'
import type { Role } from '../../../shared/utils/constants'
import { can } from '../../../shared/utils/permissions'
import type { Executor } from '../../db/client'
import { bookings, customerNotes, customers, payments, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { AppError, getPgError, notFound } from '../../lib/errors'

export interface CustomerActor { userId: string, role: Role }
type CustomerInput = z.output<typeof customerInput>

/** Digits only, with Nigeria's 0 / +234 prefix dropped so 0803… and +234 803… are one number. */
const digits = (value: string) => value.replace(/\D/g, '').replace(/^(?:2340?|0)(\d{10})$/, '$1')
const phoneDigits = sql<string>`regexp_replace(regexp_replace(${customers.phone}, '\\D', '', 'g'), '^(2340?|0)([0-9]{10})$', '\\2')`
const byEmail = (email: string) => eq(sql`lower(${customers.email})`, email.toLowerCase())

/**
 * Finds the customer a booking belongs to, or creates one. Call inside the booking transaction.
 *
 * The email identifies a customer. A phone number only does when it cannot contradict an email,
 * because people share phones. Existing records are never changed: the input may come from the
 * public booking form.
 */
export async function findOrCreateCustomer(
  tx: Executor,
  businessId: string,
  input: { name: string, email: string | null, phone: string | null }
): Promise<{ id: string }> {
  const find = async (condition: SQL | undefined) => {
    const [row] = await tx.select({ id: customers.id }).from(customers)
      .where(and(eq(customers.businessId, businessId), condition))
      .orderBy(asc(customers.createdAt), asc(customers.id))
      .limit(1)
    return row
  }

  if (input.email) {
    const match = await find(byEmail(input.email))
    if (match) return match
  }
  if (input.phone) {
    const phone = digits(input.phone)
    // Phones have no unique index, so simultaneous first bookings from one number queue here.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`customer:${businessId}:${phone}`}, 0))`)
    const match = await find(and(eq(phoneDigits, phone), input.email ? isNull(customers.email) : undefined))
    if (match) return match
  }

  const [created] = await tx.insert(customers)
    .values({ businessId, name: input.name, email: input.email, phone: input.phone })
    // The unique index on (business_id, lower(email)) decides between simultaneous first bookings.
    .onConflictDoNothing()
    .returning({ id: customers.id })
  if (created) return created

  // Lost the race: the winner has committed, otherwise the insert would still be waiting.
  const winner = input.email ? await find(byEmail(input.email)) : undefined
  if (!winner) throw new AppError('CONFLICT', 'Please try again.')
  return winner
}

const escapeLike = (value: string) => value.replace(/[\\%_]/g, '\\$&')

function searchCondition(search: string | undefined): SQL | undefined {
  if (!search) return undefined
  const pattern = `%${escapeLike(search)}%`
  const conditions = [ilike(customers.name, pattern), ilike(customers.email, pattern), ilike(customers.phone, pattern)]
  // Formatting and the 0 / +234 prefix are ignored: "0803 123" finds "+234 803 123 4567".
  const partialNumber = search.replace(/\D/g, '').replace(/^(?:2340?|0)/, '')
  if (/^[\d\s().+-]+$/.test(search) && partialNumber.length >= 3) {
    conditions.push(sql`${phoneDigits} LIKE ${`%${partialNumber}%`}`)
  }
  return or(...conditions)
}

/** Booking aggregates for the outer `customers` row, computed by Postgres in the same query. */
const bookingStats = (db: Executor) => db
  .select({
    totalBookings: count().as('total_bookings'),
    completedBookings: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'completed')`.mapWith(Number).as('completed_bookings'),
    cancelledBookings: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'cancelled')`.mapWith(Number).as('cancelled_bookings'),
    noShows: sql<number>`count(*) FILTER (WHERE ${bookings.status} = 'no_show')`.mapWith(Number).as('no_shows'),
    lastBookingAt: sql<Date | null>`max(${bookings.startsAt}) FILTER (WHERE ${bookings.startsAt} <= now() AND ${bookings.status} <> 'cancelled')`
      .mapWith(bookings.startsAt).as('last_booking_at'),
    nextBookingAt: sql<Date | null>`min(${bookings.startsAt}) FILTER (WHERE ${bookings.startsAt} > now() AND ${bookings.status} IN ('pending', 'confirmed'))`
      .mapWith(bookings.startsAt).as('next_booking_at')
  })
  .from(bookings)
  .where(and(eq(bookings.businessId, customers.businessId), eq(bookings.customerId, customers.id)))
  .as('stats')

export async function listCustomers(
  ctx: AppContext, businessId: string, query: z.output<typeof customerListQuery>
): Promise<Page<CustomerListItemDto>> {
  const { page, pageSize, sort, search } = query
  const where = and(eq(customers.businessId, businessId), searchCondition(search))
  const stats = bookingStats(ctx.db)
  const order = {
    recent: [desc(customers.createdAt)],
    name: [asc(sql`lower(${customers.name})`)],
    bookings: [desc(stats.totalBookings), desc(customers.createdAt)]
  }[sort]

  const [rows, [totals]] = await Promise.all([
    ctx.db.select({ customer: customers, stats: {
      totalBookings: stats.totalBookings,
      completedBookings: stats.completedBookings,
      noShows: stats.noShows,
      lastBookingAt: stats.lastBookingAt
    } })
      .from(customers)
      .innerJoinLateral(stats, sql`true`)
      .where(where)
      .orderBy(...order, asc(customers.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    ctx.db.select({ total: count() }).from(customers).where(where)
  ])
  return {
    items: rows.map(({ customer, stats }) => ({
      id: customer.id,
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
      ...stats,
      lastBookingAt: stats.lastBookingAt?.toISOString() ?? null,
      createdAt: customer.createdAt.toISOString()
    })),
    total: totals!.total,
    page,
    pageSize
  }
}

const canDeleteNote = (actor: CustomerActor, authorId: string | null) => actor.role !== 'staff' || authorId === actor.userId

function toNoteDto(note: typeof customerNotes.$inferSelect, authorName: string | null, actor: CustomerActor): CustomerNoteDto {
  return { id: note.id, body: note.body, authorName, createdAt: note.createdAt.toISOString(), canDelete: canDeleteNote(actor, note.authorId) }
}

async function getTotalPaid(db: Executor, businessId: string, customerId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${payments.paidMinor} - ${payments.refundedMinor}), 0)`.mapWith(Number) })
    .from(payments)
    .innerJoin(bookings, and(eq(bookings.businessId, payments.businessId), eq(bookings.id, payments.bookingId)))
    .where(and(eq(payments.businessId, businessId), eq(bookings.customerId, customerId)))
  return row!.total
}

export async function getCustomer(ctx: AppContext, businessId: string, customerId: string, actor: CustomerActor): Promise<CustomerDetailDto> {
  const { db } = ctx
  const stats = bookingStats(db)
  const [[row], notes, totalPaidMinor] = await Promise.all([
    db.select({ customer: customers, stats: {
      totalBookings: stats.totalBookings,
      completedBookings: stats.completedBookings,
      cancelledBookings: stats.cancelledBookings,
      noShows: stats.noShows,
      lastBookingAt: stats.lastBookingAt,
      nextBookingAt: stats.nextBookingAt
    } })
      .from(customers)
      .innerJoinLateral(stats, sql`true`)
      .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId))),
    db.select({ note: customerNotes, authorName: user.name })
      .from(customerNotes)
      .leftJoin(user, eq(user.id, customerNotes.authorId))
      .where(and(eq(customerNotes.businessId, businessId), eq(customerNotes.customerId, customerId)))
      .orderBy(desc(customerNotes.createdAt)),
    can(actor.role, 'payments:read') ? getTotalPaid(db, businessId, customerId) : null
  ])
  if (!row) throw notFound('Customer')
  return {
    id: row.customer.id,
    name: row.customer.name,
    email: row.customer.email,
    phone: row.customer.phone,
    ...row.stats,
    lastBookingAt: row.stats.lastBookingAt?.toISOString() ?? null,
    nextBookingAt: row.stats.nextBookingAt?.toISOString() ?? null,
    totalPaidMinor,
    notes: notes.map(({ note, authorName }) => toNoteDto(note, authorName, actor)),
    createdAt: row.customer.createdAt.toISOString()
  }
}

function rethrowDuplicateEmail(error: unknown): never {
  if (getPgError(error)?.constraint === 'customers_business_email_uq') {
    throw new AppError('CONFLICT', 'A customer with this email already exists.', { email: 'Already used by another customer' })
  }
  throw error
}

export async function createCustomer(ctx: AppContext, businessId: string, input: CustomerInput, actor: CustomerActor): Promise<CustomerDetailDto> {
  const [created] = await ctx.db.insert(customers).values({ businessId, ...input }).returning({ id: customers.id }).catch(rethrowDuplicateEmail)
  return getCustomer(ctx, businessId, created!.id, actor)
}

export async function updateCustomer(
  ctx: AppContext, businessId: string, customerId: string, input: CustomerInput, actor: CustomerActor
): Promise<CustomerDetailDto> {
  const [updated] = await ctx.db.update(customers).set(input)
    .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId)))
    .returning({ id: customers.id })
    .catch(rethrowDuplicateEmail)
  if (!updated) throw notFound('Customer')
  return getCustomer(ctx, businessId, customerId, actor)
}

export async function addCustomerNote(
  ctx: AppContext, businessId: string, customerId: string, body: string, actor: CustomerActor & { name: string }
): Promise<CustomerNoteDto> {
  const [customer] = await ctx.db.select({ id: customers.id }).from(customers)
    .where(and(eq(customers.businessId, businessId), eq(customers.id, customerId)))
  if (!customer) throw notFound('Customer')
  const [note] = await ctx.db.insert(customerNotes).values({ businessId, customerId, authorId: actor.userId, body }).returning()
  return toNoteDto(note!, actor.name, actor)
}

export async function deleteCustomerNote(ctx: AppContext, businessId: string, customerId: string, noteId: string, actor: CustomerActor) {
  const own = and(eq(customerNotes.businessId, businessId), eq(customerNotes.customerId, customerId), eq(customerNotes.id, noteId))
  const [note] = await ctx.db.select({ authorId: customerNotes.authorId }).from(customerNotes).where(own)
  if (!note) throw notFound('Note')
  if (!canDeleteNote(actor, note.authorId)) throw new AppError('FORBIDDEN', 'Only the author or an admin can delete this note.')
  await ctx.db.delete(customerNotes).where(own)
}
