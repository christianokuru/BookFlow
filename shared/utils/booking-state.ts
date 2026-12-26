import type { BookingStatus } from './constants'

/** Allowed transitions. `cancelled`, `completed` and `no_show` are corrections-only or terminal. */
export const BOOKING_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['completed', 'cancelled', 'no_show'],
  completed: ['no_show'],
  no_show: ['completed'],
  cancelled: []
}

export function canTransition(from: BookingStatus, to: BookingStatus): boolean {
  return BOOKING_TRANSITIONS[from].includes(to)
}

/** Statuses that keep the calendar slot occupied. Must match the exclusion constraint in the database. */
export const SLOT_HOLDING_STATUSES = ['pending', 'confirmed', 'completed'] as const satisfies readonly BookingStatus[]

/** Statuses in which a booking can still be moved. */
export const isReschedulable = (status: BookingStatus) => status === 'pending' || status === 'confirmed'
