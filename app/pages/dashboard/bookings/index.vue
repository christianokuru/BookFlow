<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import type { BookingListItemDto, Page } from '#shared/types/api'
import { BOOKING_STATUSES, type BookingStatus } from '#shared/utils/constants'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Bookings' })

const PAGE_SIZE = 20

const { api, business, can } = useBusiness()
const { openNewBooking } = useNewBooking()
const route = useRoute()
const router = useRouter()

const timezone = computed(() => business.value!.timezone)
const text = (key: string) => typeof route.query[key] === 'string' ? route.query[key] as string : undefined

/** The URL is the state: filters survive refresh, back and sharing. Changing one returns to page 1. */
function setQuery(changes: Record<string, string | undefined>) {
  return router.replace({ query: { ...route.query, page: undefined, ...changes } })
}

const PERIODS = [
  { label: 'Upcoming', value: 'upcoming' },
  { label: 'Today', value: 'today' },
  { label: 'This week', value: 'week' },
  { label: 'Past', value: 'past' },
  { label: 'All dates', value: 'all' },
  { label: 'Custom range', value: 'custom' }
]
const period = computed({
  get: () => PERIODS.find(p => p.value === text('when'))?.value ?? 'upcoming',
  set: value => setQuery({ when: value === 'upcoming' ? undefined : value, from: undefined, to: undefined })
})
const localDate = (key: string) => isLocalDate(route.query[key]) ? route.query[key] as string : ''
const from = computed({ get: () => localDate('from'), set: value => setQuery({ from: value || undefined }) })
const to = computed({ get: () => localDate('to'), set: value => setQuery({ to: value || undefined }) })

const status = computed({
  get: () => BOOKING_STATUSES.find(s => s === text('status')) ?? 'all',
  set: (value: BookingStatus | 'all') => setQuery({ status: value === 'all' ? undefined : value })
})
const staffId = computed({ get: () => text('staff') ?? null, set: value => setQuery({ staff: value ?? undefined }) })
const page = computed({
  get: () => Math.max(1, Number.parseInt(text('page') ?? '1') || 1),
  set: value => setQuery({ page: value === 1 ? undefined : String(value) })
})

const searchInput = ref(text('search') ?? '')
const search = useDebounced(searchInput)
watch(search, value => setQuery({ search: value.trim() || undefined }))

const range = computed(() => {
  const today = todayInZone(timezone.value)
  switch (period.value) {
    case 'upcoming': return { from: today, sort: 'starts_asc' }
    case 'today': return { from: today, to: today, sort: 'starts_asc' }
    case 'week': return { from: weekStart(today), to: addDays(weekStart(today), 6), sort: 'starts_asc' }
    case 'past': return { to: addDays(today, -1), sort: 'starts_desc' }
    case 'custom': return { from: from.value || undefined, to: to.value || undefined, sort: 'starts_asc' }
    default: return { sort: 'starts_desc' }
  }
})

const { data, status: loadStatus, error, refresh } = useFetch<Page<BookingListItemDto>>(() => `${api.value}/bookings`, {
  query: computed(() => ({
    ...range.value,
    status: status.value === 'all' ? undefined : status.value,
    staffId: staffId.value ?? undefined,
    customerId: text('customer'),
    search: text('search'),
    page: page.value,
    pageSize: PAGE_SIZE
  }))
})
const loading = computed(() => loadStatus.value === 'pending' || loadStatus.value === 'idle')
const bookings = computed(() => data.value?.items ?? [])
const total = computed(() => data.value?.total ?? 0)
const isFiltered = computed(() => ['when', 'from', 'to', 'status', 'staff', 'search', 'customer'].some(key => route.query[key]))

async function clearFilters() {
  searchInput.value = ''
  await router.replace({ query: {} })
}

const tabs: { label: string, value: BookingStatus | 'all' }[] = [{ label: 'All', value: 'all' }, ...BOOKING_STATUSES.map(s => ({ label: BOOKING_STATUS_META[s].label, value: s }))]
const columns = computed<TableColumn<BookingListItemDto>[]>(() => [
  { accessorKey: 'startsAt', header: 'When' },
  { accessorKey: 'customer', header: 'Customer' },
  { accessorKey: 'serviceName', header: 'Service' },
  { accessorKey: 'staff', header: 'With' },
  { accessorKey: 'status', header: 'Status' },
  ...(can('payments:read') ? [{ accessorKey: 'paymentStatus', header: 'Payment' }] : []),
  { accessorKey: 'priceMinor', header: 'Price', meta: { class: { th: 'text-end', td: 'text-end' } } }
])
</script>

<template>
  <div>
    <AppPageHeader title="Bookings" description="Every appointment, from your booking page and your own calendar." />

    <div class="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
      <AppSegmented v-model="status" :items="tabs" class="w-max" />
    </div>

    <div class="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_12rem_14rem]">
      <UInput v-model="searchInput" type="search" icon="i-lucide-search" placeholder="Reference, name, phone or email" aria-label="Search bookings" class="col-span-2 lg:col-span-1" />
      <USelect v-model="period" :items="PERIODS" icon="i-lucide-calendar" aria-label="Dates" />
      <BookingStaffSelect v-model="staffId" any-label="All staff" :active-only="false" aria-label="Staff" />
      <div v-if="period === 'custom'" class="col-span-2 grid grid-cols-2 gap-2 lg:col-span-3 lg:max-w-md">
        <UFormField label="From"><UInput v-model.lazy="from" type="date" :max="to || undefined" /></UFormField>
        <UFormField label="To"><UInput v-model.lazy="to" type="date" :min="from || undefined" /></UFormField>
      </div>
    </div>

    <div v-if="error" class="glass"><AppErrorState :message="toApiError(error).message" @retry="refresh()" /></div>

    <div v-else-if="!loading && !bookings.length" class="glass">
      <AppEmptyState v-if="isFiltered" icon="i-lucide-search-x" title="No bookings match" description="Try other dates or fewer filters.">
        <UButton color="neutral" variant="subtle" label="Clear filters" @click="clearFilters" />
      </AppEmptyState>
      <AppEmptyState v-else icon="i-lucide-calendar-plus" title="No upcoming bookings" description="Share your booking page, or add an appointment yourself.">
        <UButton v-if="can('bookings:write')" label="New booking" icon="i-lucide-plus" @click="openNewBooking()" />
        <UButton color="neutral" variant="subtle" label="See past bookings" @click="() => { period = 'past' }" />
      </AppEmptyState>
    </div>

    <template v-else>
      <ul class="space-y-2 md:hidden" :aria-busy="loading">
        <template v-if="!data">
          <USkeleton v-for="i in 6" :key="i" class="h-[5.25rem] rounded-md" />
        </template>
        <li v-for="booking in bookings" :key="booking.id" class="transition-opacity" :class="{ 'opacity-60': loading }">
          <BookingAgendaItem :booking="booking" :timezone="timezone" show-date />
        </li>
      </ul>

      <div class="glass hidden overflow-hidden md:block">
        <UTable
          :data="bookings"
          :columns="columns"
          :loading="loading"
          caption="Bookings"
          :ui="{ base: 'min-w-full', td: 'text-toned', caption: 'sr-only', tr: 'relative hover:bg-elevated/50 transition-colors' }"
        >
          <template #startsAt-cell="{ row }">
            <!-- The link covers the whole row while staying one focusable element. -->
            <NuxtLink :to="`/dashboard/bookings/${row.original.id}`" class="font-medium text-highlighted after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary">
              {{ formatDay(row.original.startsAt, timezone) }}
              <span class="block text-xs font-normal text-muted tabular-nums">{{ formatTime(row.original.startsAt, timezone) }}–{{ formatTime(row.original.endsAt, timezone) }}</span>
            </NuxtLink>
          </template>
          <template #customer-cell="{ row }">
            <span class="block max-w-48 truncate text-highlighted">{{ row.original.customer.name }}</span>
            <span class="text-xs text-muted">{{ row.original.reference }}</span>
          </template>
          <template #serviceName-cell="{ row }"><span class="block max-w-52 truncate">{{ row.original.serviceName }}</span></template>
          <template #staff-cell="{ row }">{{ row.original.staff.name }}</template>
          <template #status-cell="{ row }"><BookingStatusBadge :status="row.original.status" /></template>
          <template #paymentStatus-cell="{ row }"><PaymentStatusBadge v-if="row.original.paymentStatus" :status="row.original.paymentStatus" /></template>
          <template #priceMinor-cell="{ row }"><span class="tabular-nums">{{ formatMoney(row.original.priceMinor, row.original.currency) }}</span></template>
        </UTable>
      </div>

      <div v-if="total" class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p class="text-sm text-muted">{{ total.toLocaleString('en') }} {{ total === 1 ? 'booking' : 'bookings' }}</p>
        <UPagination v-if="total > PAGE_SIZE" v-model:page="page" :total="total" :items-per-page="PAGE_SIZE" :sibling-count="1" active-color="neutral" active-variant="subtle" />
      </div>
    </template>
  </div>
</template>
