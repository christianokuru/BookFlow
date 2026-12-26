import type { Permission } from '#shared/utils/permissions'
import { can as roleCan } from '#shared/utils/permissions'

/**
 * The business selected in the dashboard. The choice is a UI preference only:
 * the server re-checks membership and role on every request.
 */
export function useBusiness() {
  const { me } = useMe()
  const selectedId = useCookie<string | null>('bookflow_business', { default: () => null, maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })

  const businesses = computed(() => me.value?.businesses ?? [])
  const business = computed(() => businesses.value.find(b => b.businessId === selectedId.value) ?? businesses.value[0] ?? null)

  /** Prefix for tenant endpoints, e.g. `${api.value}/services`. */
  const api = computed(() => `/api/businesses/${business.value?.businessId}`)

  return {
    businesses,
    business,
    api,
    can: (permission: Permission) => roleCan(business.value?.role, permission),
    selectBusiness: (businessId: string) => { selectedId.value = businessId }
  }
}
