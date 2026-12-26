<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

const MAX_CHIPS = 3
const props = defineProps<{ date: string, timezone: string, bookings: Map<string, BookingListItemDto[]> }>()

const today = computed(() => todayInZone(props.timezone))
const days = computed(() => weekDates(props.date).map(date => ({ date, bookings: props.bookings.get(date) ?? [] })))
</script>

<template>
  <!-- Small screens get dots only; the agenda beside this shows the details. -->
  <ul class="grid grid-cols-7 overflow-hidden rounded-md border border-default">
    <li v-for="day in days" :key="day.date" class="relative min-w-0 border-default not-first:border-s md:min-h-44" :class="{ 'bg-primary/8': day.date === today }">
      <NuxtLink
        :to="{ path: '/dashboard/calendar', query: { date: day.date } }"
        class="flex flex-col items-center gap-1 py-2.5 hover:bg-elevated/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        :aria-current="day.date === today ? 'date' : undefined"
        :aria-label="`${formatDate(day.date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${day.bookings.length} ${day.bookings.length === 1 ? 'booking' : 'bookings'}`"
      >
        <span class="text-xs text-muted">{{ formatDate(day.date, { weekday: 'short' }) }}</span>
        <span class="grid size-8 place-items-center rounded-full text-sm font-semibold" :class="day.date === today ? 'bg-primary text-inverted' : 'text-highlighted'">{{ Number(day.date.slice(8)) }}</span>
        <span class="flex h-1.5 gap-0.5 md:hidden"><span v-for="booking in day.bookings.slice(0, 3)" :key="booking.id" class="size-1.5 rounded-full" :class="BOOKING_STATUS_META[booking.status].bar" /></span>
      </NuxtLink>
      <div class="hidden space-y-1 px-1 pb-2 md:block">
        <BookingChip v-for="booking in day.bookings.slice(0, MAX_CHIPS)" :key="booking.id" :booking="booking" :timezone="timezone" />
        <p v-if="day.bookings.length > MAX_CHIPS" class="px-1.5 text-xs font-medium text-muted">+{{ day.bookings.length - MAX_CHIPS }} more</p>
      </div>
    </li>
  </ul>
</template>
