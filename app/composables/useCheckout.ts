import type { CheckoutDto } from '#shared/types/api'

export type CheckoutOutcome = 'paid' | 'pending' | 'unpaid'

/** Opens a hosted payment page. `leaving` stays true while the browser navigates, so the button cannot be pressed twice. */
export function useCheckout() {
  const leaving = ref(false)

  async function pay(endpoint: string, body: object) {
    leaving.value = true
    try {
      const { url } = await $fetch<CheckoutDto>(endpoint, { method: 'POST', body })
      window.location.assign(url)
    } catch (error) {
      leaving.value = false
      throw error
    }
  }
  // Coming back with the browser's back button can restore the page as it was left.
  const onPageShow = () => { leaving.value = false }
  onMounted(() => window.addEventListener('pageshow', onPageShow))
  onBeforeUnmount(() => window.removeEventListener('pageshow', onPageShow))

  return { leaving, pay }
}

/**
 * What the payer is told after returning. While the gateway is still working on it, `refresh` runs a
 * few times until `isSettled` says the payment has arrived. `hasPaid` backs up a claimed success:
 * anyone can type `?payment=paid`.
 */
export function useCheckoutOutcome(refresh: () => Promise<unknown>, isSettled: () => boolean, hasPaid: () => boolean) {
  const { query } = useRoute()
  const returned = ['paid', 'pending', 'unpaid'].find(state => state === query.payment) as CheckoutOutcome | undefined
  const outcome = ref<CheckoutOutcome | null>(returned ?? null)

  onMounted(async () => {
    for (let i = 0; i < 6 && outcome.value === 'pending'; i++) {
      await new Promise(resolve => setTimeout(resolve, 5000))
      await refresh()
      if (isSettled()) outcome.value = 'paid'
    }
  })
  return computed(() => outcome.value === 'paid' && !hasPaid() ? null : outcome.value)
}
