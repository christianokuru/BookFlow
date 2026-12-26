<script setup lang="ts">
import type { CustomerListItemDto, Page } from '#shared/types/api'
import { useListQuery } from '~/composables/useListQuery'

const PAGE_SIZE = 20
const SORTS = [
  { label: 'Most recent', value: 'recent' },
  { label: 'Name', value: 'name' },
  { label: 'Most bookings', value: 'bookings' }
]

const { api, business, can } = useBusiness()
const { page, filters, search, setFilter } = useListQuery(['search', 'sort'])
const sort = computed(() => SORTS.some(s => s.value === filters.value.sort) ? filters.value.sort! : 'recent')

const { data, status, error, refresh } = useFetch<Page<CustomerListItemDto>>(() => `${api.value}/customers`, {
  query: computed(() => ({ page: page.value, pageSize: PAGE_SIZE, sort: sort.value, search: filters.value.search }))
})

const editorOpen = ref(false)
const lastSeen = (customer: CustomerListItemDto) => customer.lastBookingAt
  ? formatInZone(customer.lastBookingAt, business.value!.timezone, { day: 'numeric', month: 'short', year: 'numeric' })
  : 'No bookings yet'
</script>

<template>
  <div>
    <AppPageHeader title="Customers" description="Everyone who has booked with you or been added by your team.">
      <UButton v-if="can('customers:write')" icon="i-lucide-user-plus" label="New customer" @click="() => { editorOpen = true }" />
    </AppPageHeader>

    <div class="mb-4 flex flex-col gap-3 sm:flex-row">
      <UInput v-model="search" type="search" icon="i-lucide-search" placeholder="Search name, email or phone" aria-label="Search customers" maxlength="100" class="sm:max-w-sm" />
      <USelect :model-value="sort" :items="SORTS" icon="i-lucide-arrow-up-down" aria-label="Sort customers" class="sm:w-48" @update:model-value="setFilter('sort', $event === 'recent' ? undefined : $event)" />
    </div>

    <div class="glass overflow-hidden" :aria-busy="status === 'pending'">
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <SettingsListSkeleton v-else-if="!data" />
      <AppEmptyState v-else-if="!data.items.length && filters.search" icon="i-lucide-search-x" title="No matching customers" :description="`Nothing matches “${filters.search}”.`">
        <UButton color="neutral" variant="subtle" label="Clear search" @click="() => { search = '' }" />
      </AppEmptyState>
      <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-users" title="No customers yet" description="People are added here automatically when they book." />
      <template v-else>
        <div aria-hidden="true" class="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_6rem_6rem_9rem] gap-4 border-b border-default px-5 py-3 text-xs font-medium text-muted md:grid">
          <span>Customer</span><span>Contact</span><span class="text-end">Bookings</span><span class="text-end">No-shows</span><span class="text-end">Last booking</span>
        </div>
        <ul class="divide-y divide-default transition-opacity" :class="{ 'opacity-60': status === 'pending' }">
          <li v-for="customer in data.items" :key="customer.id">
            <NuxtLink
              :to="`/dashboard/customers/${customer.id}`"
              class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-elevated/50 focus-visible:bg-elevated/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-5 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_6rem_6rem_9rem]"
            >
              <span class="flex min-w-0 items-center gap-3">
                <UAvatar :alt="customer.name" size="lg" />
                <span class="min-w-0">
                  <span class="block truncate font-medium text-highlighted">{{ customer.name }}</span>
                  <span class="block truncate text-sm text-muted md:hidden">{{ customer.phone ?? customer.email }}</span>
                </span>
              </span>
              <span class="hidden min-w-0 text-sm md:block">
                <span v-if="customer.phone" class="block truncate text-toned">{{ customer.phone }}</span>
                <span v-if="customer.email" class="block truncate text-muted">{{ customer.email }}</span>
              </span>
              <span class="text-end text-sm tabular-nums text-toned">{{ customer.totalBookings }}<span class="ms-1 text-muted md:sr-only">{{ customer.totalBookings === 1 ? 'booking' : 'bookings' }}</span></span>
              <span class="hidden text-end text-sm tabular-nums md:block" :class="customer.noShows ? 'text-error' : 'text-dimmed'">{{ customer.noShows }}<span class="sr-only">&nbsp;no-shows</span></span>
              <span class="hidden text-end text-sm text-muted md:block">{{ lastSeen(customer) }}</span>
            </NuxtLink>
          </li>
        </ul>
      </template>
    </div>
    <SettingsPager v-if="data" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />

    <CustomersEditor v-if="can('customers:write')" v-model:open="editorOpen" @saved="navigateTo(`/dashboard/customers/${$event.id}`)" />
  </div>
</template>
