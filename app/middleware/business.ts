/** Requires at least one business. Use after `auth`. Whoever runs BookFlow without one belongs in the admin area. */
export default defineNuxtRouteMiddleware(() => {
  const { businesses } = useBusiness()
  if (!businesses.value.length) return navigateTo(useMe().me.value?.isOperator ? '/admin' : '/onboarding')
})
