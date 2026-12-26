import type { Permission } from '#shared/utils/permissions'

interface NavItem { label: string, icon: string, to: string, permission: Permission }

const ITEMS: NavItem[] = [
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

/** Dashboard destinations the current role can use, with the active one resolved. */
export function useNavigation() {
  const route = useRoute()
  const { can } = useBusiness()

  const items = computed(() => ITEMS.filter(item => can(item.permission)).map(item => ({
    ...item,
    active: item.to === '/dashboard' ? route.path === item.to : route.path.startsWith(item.to)
  })))
  const current = computed(() => items.value.find(item => item.active) ?? null)

  return { items, current }
}
