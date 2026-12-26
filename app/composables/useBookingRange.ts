import type { BookingListItemDto, Page } from '#shared/types/api'

const PAGE_SIZE = 100
/** Upper bound for one calendar view; beyond this a month grid is unreadable anyway. */
const MAX_PAGES = 10

interface RangeQuery { from: string, to: string, staffId?: string }

/** Every booking between two local dates (inclusive), ordered by start, across result pages. */
export function useBookingRange(name: string, query: MaybeRefOrGetter<RangeQuery>) {
  const { api, business } = useBusiness()

  const { data, status, error, refresh } = useAsyncData(
    () => `${name}:${business.value?.businessId}:${JSON.stringify(toValue(query))}`,
    async () => {
      const load = (page: number) => $fetch<Page<BookingListItemDto>>(`${api.value}/bookings`, {
        query: { ...toValue(query), page, pageSize: PAGE_SIZE, sort: 'starts_asc' }
      })
      const first = await load(1)
      const pages = Math.min(MAX_PAGES, Math.ceil(first.total / PAGE_SIZE))
      const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => load(i + 2)))
      return [first, ...rest].flatMap(page => page.items)
    }
  )

  const bookings = computed(() => data.value ?? [])
  const byDate = computed(() => {
    const map = new Map<string, BookingListItemDto[]>()
    for (const booking of bookings.value) {
      if (booking.status === 'cancelled') continue
      const date = dateInZone(booking.startsAt, business.value!.timezone)
      map.set(date, [...(map.get(date) ?? []), booking])
    }
    return map
  })
  return { bookings, byDate, status, error, refresh }
}
