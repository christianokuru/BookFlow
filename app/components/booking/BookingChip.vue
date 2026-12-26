<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

/** Small calendar event linking to its booking. */
const props = defineProps<{ booking: BookingListItemDto, timezone: string }>()
const meta = computed(() => BOOKING_STATUS_META[props.booking.status])
const time = computed(() => formatTime(props.booking.startsAt, props.timezone))
</script>

<template>
  <NuxtLink
    :to="`/dashboard/bookings/${booking.id}`"
    :title="`${time} ${booking.customer.name}, ${booking.serviceName} (${meta.label})`"
    class="flex min-w-0 items-center gap-1.5 rounded-xs border px-1.5 py-1 text-xs leading-tight transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-primary"
    :class="meta.tint"
  >
    <span class="h-3 w-1 shrink-0 rounded-full" :class="meta.bar" aria-hidden="true" />
    <span class="shrink-0 tabular-nums text-toned">{{ time }}</span>
    <span class="truncate font-medium text-highlighted">{{ booking.customer.name }}</span>
    <span class="sr-only">, {{ booking.serviceName }}, {{ meta.label }}</span>
  </NuxtLink>
</template>
