import type { AdminPaymentDto, VendorListItemDto } from '#shared/types/api'
import { PLATFORM, type OperatorAction, type VendorSegment } from '#shared/utils/constants'

export const adminDay = (iso: string) => formatInZone(iso, PLATFORM.timezone, { day: 'numeric', month: 'short', year: 'numeric' })

interface SegmentMeta { label: string, icon: string, description: string, message?: (vendor: VendorListItemDto) => string }
const hello = (vendor: VendorListItemDto) => `Hello ${vendor.owner?.name.split(' ')[0] ?? vendor.name}, this is BookFlow.`
const until = (vendor: VendorListItemDto) => {
  const isOver = Date.parse(vendor.paidUntil!) < Date.now()
  return `${isOver ? 'ended' : 'ends'} on ${adminDay(vendor.paidUntil!)}`
}

/** `message` is the WhatsApp text that suits the group. The operator reads and sends it themselves. */
export const SEGMENT_META: Record<VendorSegment, SegmentMeta> = {
  all: { label: 'All vendors', icon: 'i-lucide-store', description: 'Every business on BookFlow.' },
  upgrade: {
    label: 'Ready to upgrade', icon: 'i-lucide-rocket', description: 'Used 80% or more of this month\'s bookings.',
    message: v => `${hello(v)} ${v.name} has had ${v.monthBookings} bookings this month, well done! Your ${v.planName} plan stops at ${v.monthLimit}. Would you like to upgrade so that you do not miss any?`
  },
  ending: {
    label: 'Plan ending', icon: 'i-lucide-calendar-clock', description: 'Paid plan ends within 7 days, or ended in the last 14.',
    message: v => `${hello(v)} Your paid plan for ${v.name} ${until(v)}. You can renew it under Billing in your dashboard. Do you need any help?`
  },
  quiet: {
    label: 'Going quiet', icon: 'i-lucide-trending-down', description: 'Bookings in the last 30 days are half of the 30 before, or less.',
    message: v => `${hello(v)} We noticed that ${v.name} has had fewer bookings lately. Is everything okay with your booking page? We are happy to help.`
  },
  stuck: {
    label: 'Never booked', icon: 'i-lucide-life-buoy', description: 'Signed up more than a day ago and has no booking yet.',
    message: v => `${hello(v)} Welcome! ${v.name} has no booking yet. Would you like help setting up your page and sharing your link?`
  },
  paid: { label: 'On a paid plan', icon: 'i-lucide-gem', description: 'Paid or given by you, and running now.' },
  verified: { label: 'Verified', icon: 'i-lucide-badge-check', description: 'Customers see the Verified badge.' },
  suspended: { label: 'Suspended', icon: 'i-lucide-octagon-alert', description: 'Taken offline by you.' }
}
export const vendorMessage = (vendor: VendorListItemDto, segment: VendorSegment = 'all') =>
  whatsappChatUrl(vendor.phone, vendor.timezone, (SEGMENT_META[segment].message ?? hello)(vendor))

const PLAN_NAMES = { free: 'Free', starter: 'Starter', professional: 'Professional', business: 'Business' }
export const paymentTitle = ({ kind, planId }: Pick<AdminPaymentDto, 'kind' | 'planId'>) =>
  kind === 'plan' ? `${PLAN_NAMES[planId!]} plan` : kind === 'badge' ? 'Verified badge' : 'Fee on a booking payment'

export const ACTION_META: Record<OperatorAction, { label: string, icon: string }> = {
  suspended: { label: 'Suspended', icon: 'i-lucide-octagon-alert' },
  reinstated: { label: 'Suspension lifted', icon: 'i-lucide-circle-check' },
  plan_changed: { label: 'Plan changed', icon: 'i-lucide-gem' },
  note: { label: 'Note', icon: 'i-lucide-sticky-note' },
  verification_approved: { label: 'Verified', icon: 'i-lucide-badge-check' },
  verification_returned: { label: 'Asked for more details', icon: 'i-lucide-message-square-warning' },
  verification_refused: { label: 'Verification refused', icon: 'i-lucide-circle-x' }
}

export const growth = (now: number, before: number) => before ? (now - before) / before : null
