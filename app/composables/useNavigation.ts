import type { Permission } from '#shared/utils/permissions'

export interface NavItem { label: string, icon: string, to: string }

const VENDOR_ITEMS: (NavItem & { permission: Permission })[] = [
  { label: 'Overview', icon: 'i-lucide-layout-dashboard', to: '/dashboard', permission: 'bookings:read' },
  { label: 'Calendar', icon: 'i-lucide-calendar-days', to: '/dashboard/calendar', permission: 'bookings:read' },
  { label: 'Bookings', icon: 'i-lucide-clipboard-list', to: '/dashboard/bookings', permission: 'bookings:read' },
  { label: 'Customers', icon: 'i-lucide-users', to: '/dashboard/customers', permission: 'customers:read' },
  { label: 'Services', icon: 'i-lucide-tag', to: '/dashboard/services', permission: 'services:write' },
  { label: 'Payments', icon: 'i-lucide-wallet', to: '/dashboard/payments', permission: 'payments:read' },
  { label: 'Analytics', icon: 'i-lucide-chart-column', to: '/dashboard/analytics', permission: 'analytics:read' },
  { label: 'Team', icon: 'i-lucide-user-round-cog', to: '/dashboard/team', permission: 'members:read' },
  { label: 'Settings', icon: 'i-lucide-settings', to: '/dashboard/settings', permission: 'business:update' },
  { label: 'Billing', icon: 'i-lucide-credit-card', to: '/dashboard/billing', permission: 'billing:read' }
]
/** For the people who run BookFlow. */
const ADMIN_ITEMS: NavItem[] = [
  { label: 'Overview', icon: 'i-lucide-layout-dashboard', to: '/admin' },
  { label: 'Vendors', icon: 'i-lucide-store', to: '/admin/vendors' },
  { label: 'Payments', icon: 'i-lucide-wallet', to: '/admin/payments' },
  { label: 'Verify', icon: 'i-lucide-badge-check', to: '/admin/verifications' }
]

/** Destinations of the dashboard the visitor is in, limited to what their role can use, with the active one resolved. */
export function useNavigation() {
  const route = useRoute()
  const { can } = useBusiness()

  const isAdmin = computed(() => /^\/admin(\/|$)/.test(route.path))
  const home = computed(() => isAdmin.value ? '/admin' : '/dashboard')
  const items = computed(() => (isAdmin.value ? ADMIN_ITEMS : VENDOR_ITEMS.filter(item => can(item.permission))).map(item => ({
    ...item,
    active: item.to === home.value ? route.path === item.to : route.path.startsWith(item.to)
  })))
  const current = computed(() => items.value.find(item => item.active) ?? null)

  return { items, current, home, isAdmin }
}
