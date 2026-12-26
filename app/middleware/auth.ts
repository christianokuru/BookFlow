/** Requires a signed-in user. Data access is enforced by the API; this only picks the right screen. */
export default defineNuxtRouteMiddleware(async (to) => {
  const { me, refreshMe } = useMe()
  if (me.value) return
  try {
    await refreshMe()
  } catch (error) {
    const { message } = toApiError(error)
    return abortNavigation(createError({ statusCode: 503, message, fatal: true }))
  }
  if (!me.value) return navigateTo({ path: '/login', query: { redirect: to.fullPath } })
})
