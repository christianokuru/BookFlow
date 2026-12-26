import type { ApiErrorData } from '#shared/types/api'

interface FormHandle { setErrors: (errors: { name: string, message: string }[]) => void }

/**
 * Runs one mutation at a time. Failures end up in `error`: show it with `<SettingsActionError>`
 * inside a form, or pass `toast: true` for one-tap actions that have nowhere to show it.
 */
export function useAction(options: { toast?: boolean } = {}) {
  const toast = useToast()
  const pending = ref(false)
  const error = ref<ApiErrorData | null>(null)

  async function run(action: () => Promise<unknown>, { success, form }: { success?: string, form?: FormHandle | null } = {}): Promise<boolean> {
    if (pending.value) return false
    pending.value = true
    error.value = null
    try {
      await action()
      if (success) toast.add({ title: success, color: 'success', icon: 'i-lucide-check' })
      return true
    } catch (cause) {
      error.value = toApiError(cause)
      form?.setErrors(toFormErrors(cause))
      if (options.toast) toast.add({ title: error.value.message, color: 'error', icon: 'i-lucide-circle-alert' })
      return false
    } finally {
      pending.value = false
    }
  }

  return { pending, error, run, clearError: () => { error.value = null } }
}
