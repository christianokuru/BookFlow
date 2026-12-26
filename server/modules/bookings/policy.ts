import { BOOKING_TRANSITIONS, canTransition, isReschedulable } from '../../../shared/utils/booking-state'
import type { BookingStatus } from '../../../shared/utils/constants'
import { AppError } from '../../lib/errors'

interface BookingState { status: BookingStatus, startsAt: Date }
export type CustomerChange = 'cancel' | 'reschedule'
export interface ChangePolicy { allowCustomerCancel: boolean, allowCustomerReschedule: boolean, changeWindowHours: number }

/** A deposit has to be confirmed by the business, so those bookings always wait for review. */
export const initialStatus = (source: 'public' | 'dashboard', autoConfirm: boolean, depositMinor: number): BookingStatus =>
  source === 'dashboard' || (autoConfirm && depositMinor === 0) ? 'confirmed' : 'pending'

/** Outcomes can only be recorded once the appointment has started. */
const needsStart = (status: BookingStatus) => status === 'completed' || status === 'no_show'

export const allowedTransitions = ({ status, startsAt }: BookingState, now: Date): BookingStatus[] =>
  BOOKING_TRANSITIONS[status].filter(to => !needsStart(to) || startsAt <= now)

export function assertTransition({ status, startsAt }: BookingState, to: BookingStatus, now: Date): void {
  if (!canTransition(status, to)) {
    throw new AppError('INVALID_TRANSITION', `A ${label(status)} booking cannot be changed to ${label(to)}.`)
  }
  if (needsStart(to) && startsAt > now) {
    throw new AppError('INVALID_TRANSITION', `A booking can be marked as ${label(to)} once the appointment has started.`)
  }
}

export function assertReschedulable(status: BookingStatus): void {
  if (!isReschedulable(status)) throw new AppError('INVALID_TRANSITION', `A ${label(status)} booking cannot be rescheduled.`)
}

const label = (status: BookingStatus) => status === 'no_show' ? 'no-show' : status

/** Why a customer may not make this change through their link, or null when they may. */
function customerChangeError(change: CustomerChange, booking: BookingState, policy: ChangePolicy, now: Date): AppError | null {
  const allowed = change === 'cancel' ? policy.allowCustomerCancel : policy.allowCustomerReschedule
  if (!allowed) {
    return new AppError('FORBIDDEN', `Please contact the business to ${change} this booking.`)
  }
  const deadline = booking.startsAt.getTime() - policy.changeWindowHours * 3_600_000
  if (now.getTime() > deadline) {
    return new AppError('CHANGE_WINDOW_PASSED', `It is too late to ${change} online. Please contact the business.`)
  }
  return null
}

export function assertCustomerMay(change: CustomerChange, booking: BookingState, policy: ChangePolicy, now: Date): void {
  if (change === 'cancel') assertTransition(booking, 'cancelled', now)
  else assertReschedulable(booking.status)
  const error = customerChangeError(change, booking, policy, now)
  if (error) throw error
}

/** Both customer changes need the same thing of the status: that the booking is still open. */
export const customerMay = (change: CustomerChange, booking: BookingState, policy: ChangePolicy, now: Date): boolean =>
  isReschedulable(booking.status) && customerChangeError(change, booking, policy, now) === null
