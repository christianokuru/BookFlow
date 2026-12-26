import type { MeDto } from '#shared/types/api'

/** The signed-in user and their businesses. Null when signed out. */
export function useMe() {
  const me = useState<MeDto | null>('me', () => null)
  const requestFetch = useRequestFetch()

  async function refreshMe(): Promise<MeDto | null> {
    try {
      me.value = await requestFetch<MeDto>('/api/me')
    } catch (error) {
      // Only a definite "not signed in" clears the session; a dropped connection must not.
      if ((error as { statusCode?: number }).statusCode !== 401) throw error
      me.value = null
    }
    return me.value
  }

  return { me, refreshMe }
}
