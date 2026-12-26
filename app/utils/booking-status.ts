import type { BookingStatus, PaymentStatus } from '#shared/utils/constants'

type StatusColor = 'primary' | 'success' | 'warning' | 'error' | 'neutral' | 'info'
interface StatusMeta { label: string, color: StatusColor, icon: string }
interface BookingStatusMeta extends StatusMeta { tint: string, bar: string }

/** How each status looks everywhere: badges, calendar chips (`tint`) and accent bars or dots (`bar`). */
export const BOOKING_STATUS_META: Record<BookingStatus, BookingStatusMeta> = {
  pending: { label: 'Pending', color: 'warning', icon: 'i-lucide-hourglass', tint: 'border-warning/45 bg-warning/15', bar: 'bg-warning' },
  confirmed: { label: 'Confirmed', color: 'primary', icon: 'i-lucide-calendar-check', tint: 'border-primary/45 bg-primary/15', bar: 'bg-primary' },
  completed: { label: 'Completed', color: 'success', icon: 'i-lucide-circle-check', tint: 'border-success/40 bg-success/12', bar: 'bg-success' },
  no_show: { label: 'No-show', color: 'error', icon: 'i-lucide-user-x', tint: 'border-error/45 bg-error/12', bar: 'bg-error' },
  cancelled: { label: 'Cancelled', color: 'neutral', icon: 'i-lucide-ban', tint: 'border-accented bg-elevated/60', bar: 'bg-accented' }
}

export const PAYMENT_STATUS_META: Record<PaymentStatus, StatusMeta> = {
  unpaid: { label: 'Unpaid', color: 'neutral', icon: 'i-lucide-circle-dashed' },
  partially_paid: { label: 'Part paid', color: 'warning', icon: 'i-lucide-circle-dot-dashed' },
  paid: { label: 'Paid', color: 'success', icon: 'i-lucide-circle-check' },
  refunded: { label: 'Refunded', color: 'info', icon: 'i-lucide-undo-2' }
}

/** Badge text: a darker step in light mode, where the default one is too faint on its tint. */
export const STATUS_TEXT: Record<StatusColor, string> = {
  primary: 'text-primary-700 dark:text-primary-300',
  success: 'text-success-700 dark:text-success-400',
  warning: 'text-warning-700 dark:text-warning-400',
  error: 'text-error-700 dark:text-error-400',
  info: 'text-info-700 dark:text-info-400',
  neutral: ''
}
