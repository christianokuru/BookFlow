/** Keeps a list's page, search and filters in the URL, so they survive reload, back and sharing. */
export function useListQuery<K extends string>(filterNames: readonly K[]) {
  const route = useRoute()
  const router = useRouter()

  const read = (name: string) => {
    const value = route.query[name]
    return typeof value === 'string' && value ? value : undefined
  }

  const page = computed({
    get: () => Math.max(1, Math.trunc(Number(read('page'))) || 1),
    set: value => update({ page: value > 1 ? String(value) : undefined })
  })
  const filters = computed(() => Object.fromEntries(filterNames.map(name => [name, read(name)])) as Record<K, string | undefined>)

  function update(values: Record<string, string | undefined>) {
    return router.replace({ query: { ...route.query, ...values } })
  }
  /** Changing a filter always returns to the first page. */
  const setFilter = (name: K, value: string | undefined) => update({ [name]: value || undefined, page: undefined })

  const search = ref(read('search') ?? '')
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(search, (value) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (value.trim() !== (read('search') ?? '')) void update({ search: value.trim() || undefined, page: undefined })
    }, 300)
  })
  onScopeDispose(() => clearTimeout(timer))

  return { page, filters, search, setFilter }
}
