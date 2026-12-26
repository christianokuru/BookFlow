<script setup lang="ts">
import type { BookingListItemDto, Page } from '#shared/types/api'

const props = defineProps<{ customerId: string }>()
const PAGE_SIZE = 10

const { api, business } = useBusiness()
const page = ref(1)
const { data, status, error, refresh } = useFetch<Page<BookingListItemDto>>(() => `${api.value}/bookings`, {
  query: { customerId: props.customerId, sort: 'starts_desc', page, pageSize: PAGE_SIZE }
})
</script>

<template>
  <AppPanel title="Booking history">
    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!data" :rows="3" class="-mx-5" />
    <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-calendar" title="No bookings yet" />
    <template v-else>
      <ul class="-mx-5 divide-y divide-default border-y border-default transition-opacity" :class="{ 'opacity-60': status === 'pending' }">
        <li v-for="booking in data.items" :key="booking.id">
          <NuxtLink
            :to="`/dashboard/bookings/${booking.id}`"
            class="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-elevated/50 focus-visible:bg-elevated/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate font-medium text-highlighted">{{ booking.serviceName }}</span>
              <span class="block truncate text-sm text-muted">{{ formatInZone(booking.startsAt, business!.timezone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }}</span>
            </span>
            <span class="hidden text-sm tabular-nums text-toned sm:block">{{ formatMoney(booking.priceMinor, booking.currency) }}</span>
            <BookingStatusBadge :status="booking.status" />
          </NuxtLink>
        </li>
      </ul>
      <SettingsPager v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />
    </template>
  </AppPanel>
</template>
