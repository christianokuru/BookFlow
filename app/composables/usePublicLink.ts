/** Public booking page address and the ways to share it. */
export function usePublicLink(slug: MaybeRefOrGetter<string>, name: MaybeRefOrGetter<string>) {
  const { origin, host } = useRequestURL()
  const toast = useToast()

  const url = computed(() => `${origin}/${toValue(slug)}`)
  const display = computed(() => `${host}/${toValue(slug)}`)
  const whatsappUrl = computed(() => `https://wa.me/?text=${encodeURIComponent(`Book an appointment with ${toValue(name)}: ${url.value}`)}`)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url.value)
      toast.add({ title: 'Booking link copied', icon: 'i-lucide-check', color: 'success' })
    } catch {
      toast.add({ title: 'Copying is blocked in this browser', description: url.value, color: 'warning' })
    }
  }

  return { url, display, whatsappUrl, copy }
}
