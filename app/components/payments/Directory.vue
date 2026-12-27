<script setup lang="ts">
import type { Page, PaymentListItemDto } from '#shared/types/api'
import { PAYMENT_STATUSES } from '#shared/utils/constants'
import { useListQuery } from '~/composables/useListQuery'

const PAGE_SIZE = 20
const ALL = 'all'
const STATUS_ITEMS = [{ label: 'All statuses', value: ALL }, ...PAYMENT_STATUSES.map(value => ({ label: PAYMENT_STATUS_META[value].label, value }))]

const { api, business } = useBusiness()
const { page, filters, search, setFilter } = useListQuery(['search', 'status'])
const statusFilter = computed(() => PAYMENT_STATUSES.find(s => s === filters.value.status))
const isFiltered = computed(() => !!filters.value.search || !!statusFilter.value)

const { data, status, error, refresh } = useFetch<Page<PaymentListItemDto>>(() => `${api.value}/payments`, {
  query: computed(() => ({ page: page.value, pageSize: PAGE_SIZE, status: statusFilter.value, search: filters.value.search }))
})
</script>

<template>
  <div>
    <AppPageHeader title="Payments" description="Money received for bookings. Online payments appear by themselves; record cash, transfers and POS yourself." />

    <div class="mb-4 flex flex-col gap-3 sm:flex-row">
      <UInput v-model="search" type="search" icon="i-lucide-search" placeholder="Search customer or reference" aria-label="Search payments" maxlength="100" class="sm:max-w-sm" />
      <USelect :model-value="statusFilter ?? ALL" :items="STATUS_ITEMS" icon="i-lucide-filter" aria-label="Filter by status" class="sm:w-48" @update:model-value="setFilter('status', $event === ALL ? undefined : $event)" />
    </div>

    <div class="glass overflow-hidden" :aria-busy="status === 'pending'">
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <SettingsListSkeleton v-else-if="!data" />
      <AppEmptyState v-else-if="!data.items.length && isFiltered" icon="i-lucide-search-x" title="No matching payments" description="Try another status or search." />
      <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-wallet" title="No payments yet" description="Every booking gets a payment record here, so you can track who has paid and who still owes." />
      <template v-else>
        <div aria-hidden="true" class="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_8rem_8rem_7.5rem] gap-4 border-b border-default px-5 py-3 text-xs font-medium text-muted md:grid">
          <span>Customer</span><span>Booking</span><span class="text-end">Price</span><span class="text-end">Outstanding</span><span class="text-end">Status</span>
        </div>
        <ul class="divide-y divide-default transition-opacity" :class="{ 'opacity-60': status === 'pending' }">
          <li v-for="payment in data.items" :key="payment.id">
            <NuxtLink
              :to="`/dashboard/payments/${payment.id}`"
              class="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3.5 transition-colors hover:bg-elevated/50 focus-visible:bg-elevated/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-5 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_8rem_8rem_7.5rem]"
            >
              <span class="min-w-0">
                <span class="block truncate font-medium text-highlighted">{{ payment.customerName }}</span>
                <span class="block truncate text-sm text-muted">{{ payment.reference }}</span>
              </span>
              <span class="order-3 min-w-0 text-sm md:order-none">
                <span class="block truncate text-toned">{{ payment.serviceName }}</span>
                <span class="block truncate text-muted">{{ payment.bookingStatus === 'cancelled' ? 'Cancelled · ' : '' }}{{ formatInZone(payment.startsAt, business!.timezone, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }}</span>
              </span>
              <span class="hidden text-end text-sm tabular-nums text-toned md:block">{{ formatMoney(payment.amountMinor, payment.currency) }}</span>
              <span class="order-4 self-end text-end text-sm tabular-nums md:order-none md:self-auto" :class="payment.outstandingMinor ? 'font-medium text-highlighted' : 'text-dimmed'">
                {{ formatMoney(payment.outstandingMinor, payment.currency) }}<span class="block text-xs font-normal text-muted md:sr-only"> outstanding</span>
              </span>
              <span class="order-2 text-end md:order-none"><PaymentStatusBadge :status="payment.status" /></span>
            </NuxtLink>
          </li>
        </ul>
      </template>
    </div>
    <SettingsPager v-if="data" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />
  </div>
</template>
