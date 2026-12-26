/** Requires at least one business. Use after `auth`. */
export default defineNuxtRouteMiddleware(() => {
  const { businesses } = useBusiness()
  if (!businesses.value.length) return navigateTo('/onboarding')
})
