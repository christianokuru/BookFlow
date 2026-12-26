/** Sends signed-in users past the sign-in pages. */
export default defineNuxtRouteMiddleware(async (to) => {
  const { me, refreshMe } = useMe()
  // The form is still useful if this check fails, so an outage must not block the page.
  if (!me.value) await refreshMe().catch(() => null)
  if (me.value) return navigateTo(safeRedirect(to.query.redirect))
})
