<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

/** One booking as a linked card, tinted by status. Used in agendas and the mobile list. */
const props = defineProps<{ booking: BookingListItemDto, timezone: string, showDate?: boolean }>()
const meta = computed(() => BOOKING_STATUS_META[props.booking.status])
</script>

<template>
  <NuxtLink
    :to="`/dashboard/bookings/${booking.id}`"
    class="relative block overflow-hidden rounded-md border py-3 ps-4 pe-3 transition-colors hover:bg-accented/40 focus-visible:outline-2 focus-visible:outline-primary"
    :class="meta.tint"
  >
    <span class="absolute inset-y-0 start-0 w-1" :class="meta.bar" aria-hidden="true" />
    <div class="flex items-center justify-between gap-3">
      <p class="truncate font-medium text-highlighted">{{ booking.customer.name }}</p>
      <BookingStatusBadge :status="booking.status" size="sm" />
    </div>
    <p class="truncate text-sm text-toned">{{ booking.serviceName }}</p>
    <p class="mt-1 truncate text-xs text-muted">
      <template v-if="showDate">{{ formatDay(booking.startsAt, timezone) }}, </template>{{ formatTime(booking.startsAt, timezone) }}–{{ formatTime(booking.endsAt, timezone) }} with {{ booking.staff.name }}
    </p>
  </NuxtLink>
</template>
