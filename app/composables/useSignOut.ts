/** Signs out with a full page load, so no tenant data stays in memory. */
export function useSignOut() {
  const toast = useToast()
  return async () => {
    const { error } = await authClient.signOut()
    if (error) {
      toast.add({ title: 'We could not sign you out', description: 'Check your connection and try again.', color: 'error' })
      return
    }
    await navigateTo('/login', { external: true })
  }
}
