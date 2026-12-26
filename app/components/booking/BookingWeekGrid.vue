<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

const HOUR_HEIGHT = 56
/** Shorter appointments only have room for the name. */
const TWO_LINES = 40
const DEFAULT_START = 8
const DEFAULT_END = 19

const props = defineProps<{ date: string, timezone: string, bookings: Map<string, BookingListItemDto[]> }>()
const selected = defineModel<string>({ required: true })

const today = computed(() => todayInZone(props.timezone))
const days = computed(() => weekDates(props.date))
const minutesOf = (iso: string) => timeToMinutes(formatTime(iso, props.timezone))

interface Placed { booking: BookingListItemDto, start: number, end: number, lane: number, lanes: number }

/** Bookings that overlap share the column width, one lane each. */
function place(bookings: BookingListItemDto[]): Placed[] {
  const placed: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = -1
  const close = () => {
    const lanes = Math.max(0, ...cluster.map(p => p.lane)) + 1
    cluster.forEach((p) => { p.lanes = lanes })
    cluster = []
  }
  for (const booking of bookings) {
    const start = minutesOf(booking.startsAt)
    // An appointment running past midnight is drawn to the end of its own day.
    const end = dateInZone(booking.endsAt, props.timezone) === dateInZone(booking.startsAt, props.timezone) ? minutesOf(booking.endsAt) : 1440
    if (start >= clusterEnd) close()
    const taken = new Set(cluster.filter(p => p.end > start).map(p => p.lane))
    let lane = 0
    while (taken.has(lane)) lane++
    const item = { booking, start, end, lane, lanes: 1 }
    cluster.push(item)
    placed.push(item)
    clusterEnd = Math.max(clusterEnd, end)
  }
  close()
  return placed
}

const columns = computed(() => days.value.map(date => ({ date, items: place(props.bookings.get(date) ?? []) })))
const startHour = computed(() => Math.min(DEFAULT_START, ...columns.value.flatMap(c => c.items.map(i => Math.floor(i.start / 60)))))
const endHour = computed(() => Math.max(DEFAULT_END, ...columns.value.flatMap(c => c.items.map(i => Math.ceil(i.end / 60)))))
const hours = computed(() => Array.from({ length: endHour.value - startHour.value }, (_, i) => startHour.value + i))

const position = (item: Placed) => ({
  top: `${((item.start / 60) - startHour.value) * HOUR_HEIGHT + 1}px`,
  height: `${Math.max(22, ((item.end - item.start) / 60) * HOUR_HEIGHT - 2)}px`,
  left: `calc(${(item.lane / item.lanes) * 100}% + 2px)`,
  width: `calc(${100 / item.lanes}% - 4px)`
})
</script>

<template>
  <div class="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
    <span />
    <button
      v-for="day in days"
      :key="day"
      type="button"
      :aria-pressed="day === selected"
      :aria-current="day === today ? 'date' : undefined"
      :aria-label="formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })"
      class="mb-2 flex items-center justify-center gap-1.5 rounded-md py-1 text-sm font-medium focus-visible:outline-2 focus-visible:outline-primary"
      :class="day === selected ? 'bg-accented/60 text-highlighted' : 'text-toned hover:bg-elevated/60'"
      @click="selected = day"
    >
      {{ formatDate(day, { weekday: 'short' }) }}
      <span class="grid size-6 place-items-center rounded-full text-xs" :class="{ 'bg-primary text-inverted': day === today }">{{ Number(day.slice(8)) }}</span>
    </button>

    <div aria-hidden="true">
      <p v-for="hour in hours" :key="hour" class="-translate-y-2 pe-2 text-end text-xs tabular-nums text-muted" :style="{ height: `${HOUR_HEIGHT}px` }">
        {{ minutesToTime(hour * 60) }}
      </p>
    </div>
    <div
      v-for="column in columns"
      :key="column.date"
      class="relative border-s border-default last:border-e"
      :class="{ 'bg-elevated/40': column.date === selected }"
      :style="{ height: `${hours.length * HOUR_HEIGHT}px` }"
    >
      <span v-for="hour in hours" :key="hour" class="block border-t border-default" :style="{ height: `${HOUR_HEIGHT}px` }" aria-hidden="true" />
      <NuxtLink
        v-for="item in column.items"
        :key="item.booking.id"
        :to="`/dashboard/bookings/${item.booking.id}`"
        :title="`${item.booking.customer.name}, ${item.booking.serviceName} with ${item.booking.staff.name}`"
        class="absolute overflow-hidden rounded-xs border text-xs leading-tight hover:brightness-110 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary"
        :class="BOOKING_STATUS_META[item.booking.status].tint"
        :style="position(item)"
      >
        <span class="absolute inset-y-0 start-0 w-1" :class="BOOKING_STATUS_META[item.booking.status].bar" aria-hidden="true" />
        <span class="block py-1 ps-2.5 pe-1">
          <span class="block truncate font-medium text-highlighted">{{ item.booking.customer.name }}</span>
          <span v-if="item.end - item.start >= TWO_LINES" class="block truncate text-toned tabular-nums">{{ formatTime(item.booking.startsAt, timezone) }} {{ item.booking.serviceName }}</span>
          <span class="sr-only">, {{ BOOKING_STATUS_META[item.booking.status].label }}</span>
        </span>
      </NuxtLink>
    </div>
  </div>
</template>
