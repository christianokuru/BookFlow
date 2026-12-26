import type { PublicBusinessDto } from '#shared/types/api'

/**
 * A business as customers see it, plus the page chrome every public page shares:
 * brand accent, title without the BookFlow suffix, and an honest HTTP status.
 */
export async function usePublicBusiness(slug: string) {
  // Read before awaiting: the Nuxt context is not available afterwards.
  const event = useRequestEvent()
  const route = useRoute()
  const nuxtApp = useNuxtApp()
  const request = await useFetch<PublicBusinessDto>(`/api/public/${encodeURIComponent(slug)}`, {
    key: `public-business:${slug}`,
    // Moving from the business page to the booking flow should not wait for the network again.
    getCachedData: (key, nuxtApp, { cause }) =>
      cause === 'refresh:manual' ? undefined : nuxtApp.payload.data[key] as PublicBusinessDto | undefined
  })
  const isMissing = computed(() => request.error.value?.statusCode === 404)

  // An earlier link of the business. Not a permanent redirect: browsers would remember it even after
  // the business takes the old link back.
  const current = request.data.value?.slug
  if (current && current !== slug) {
    await nuxtApp.runWithContext(() => navigateTo({ path: route.path.replace(`/${slug}`, `/${current}`), query: route.query }, { replace: true, redirectCode: 302 }))
  }
  if (event && request.error.value) setResponseStatus(event, isMissing.value ? 404 : 503)

  return { business: request.data, isMissing, retry: () => request.refresh() }
}
