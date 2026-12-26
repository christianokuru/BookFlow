import { sql } from 'drizzle-orm'
import type { BookingStatus } from '../../../shared/utils/constants'
import { bookings, businesses, businessSettings, payments, staffMembers } from '../../db/schema'

/** Everything a booking email shows, frozen when it is queued so every retry renders the same bytes. */
export interface BookingSnapshot {
  reference: string
  status: BookingStatus
  startsAt: string
  endsAt: string
  updatedAt: string
  serviceName: string
  staffName: string
  priceMinor: number
  depositMinor: number
  /** Payments minus refunds recorded so far. */
  paidMinor: number
  currency: string
  customerName: string
  customerEmail: string | null
  customerPhone: string | null
  customerNote: string | null
  cancellationReason: string | null
  business: {
    name: string
    email: string
    phone: string | null
    address: string | null
    city: string | null
    timezone: string
    logoAssetId: string | null
    instructions: string | null
  }
}

export interface BookingEmailPayload extends BookingSnapshot {
  /** Set on reschedule emails. */
  previousStartsAt?: string
  /** Set when the email announces an online payment. */
  receivedMinor?: number
}

/** Builds a `BookingSnapshot` in SQL. Select it from `snapshotFrom`. */
export const snapshotJson = sql<BookingSnapshot>`jsonb_build_object(
  'reference', ${bookings.reference},
  'status', ${bookings.status},
  'startsAt', ${bookings.startsAt},
  'endsAt', ${bookings.endsAt},
  'updatedAt', ${bookings.updatedAt},
  'serviceName', ${bookings.serviceName},
  'staffName', ${staffMembers.name},
  'priceMinor', ${bookings.priceMinor},
  'depositMinor', ${bookings.depositMinor},
  'paidMinor', coalesce(${payments.paidMinor} - ${payments.refundedMinor}, 0),
  'currency', ${bookings.currency},
  'customerName', ${bookings.customerName},
  'customerEmail', ${bookings.customerEmail},
  'customerPhone', ${bookings.customerPhone},
  'customerNote', ${bookings.customerNote},
  'cancellationReason', ${bookings.cancellationReason},
  'business', jsonb_build_object(
    'name', ${businesses.name},
    'email', ${businesses.email},
    'phone', ${businesses.phone},
    'address', ${businesses.address},
    'city', ${businesses.city},
    'timezone', ${businesses.timezone},
    'logoAssetId', ${businesses.logoAssetId},
    'instructions', ${businessSettings.bookingInstructions}
  )
)`

export const snapshotFrom = sql`${bookings}
  JOIN ${businesses} ON ${businesses.id} = ${bookings.businessId}
  JOIN ${businessSettings} ON ${businessSettings.businessId} = ${bookings.businessId}
  JOIN ${staffMembers} ON ${staffMembers.id} = ${bookings.staffId}
  LEFT JOIN ${payments} ON ${payments.bookingId} = ${bookings.id}`
