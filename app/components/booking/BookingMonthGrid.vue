<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

const MAX_CHIPS = 3

const props = defineProps<{ month: string, timezone: string, bookings: Map<string, BookingListItemDto[]> }>()
const selected = defineModel<string>({ required: true })

const today = computed(() => todayInZone(props.timezone))
const cells = computed(() => monthDates(props.month).map((date) => {
  const all = props.bookings.get(date) ?? []
  // Never hide a single booking behind "+1 more": it would take the same space.
  const visible = all.length > MAX_CHIPS ? all.slice(0, MAX_CHIPS - 1) : all
  return { date, visible, hidden: all.length - visible.length, count: all.length, outside: monthOf(date) !== props.month }
}))
const label = (date: string, count: number) =>
  `${formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${count} ${count === 1 ? 'booking' : 'bookings'}`
</script>

<template>
  <div>
    <div class="grid grid-cols-7">
      <p v-for="day in WEEKDAYS" :key="day.value" class="pb-2 text-center text-sm font-medium text-toned">{{ day.short }}</p>
    </div>
    <ul class="grid grid-cols-7 overflow-hidden rounded-md border-s border-t border-default">
      <li
        v-for="cell in cells"
        :key="cell.date"
        class="relative min-h-28 min-w-0 border-e border-b border-default p-1.5 transition-colors"
        :class="[cell.date === selected ? 'bg-primary/8' : 'hover:bg-elevated/40', { 'bg-muted/40': cell.outside && cell.date !== selected }]"
      >
        <button
          type="button"
          class="absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          :aria-label="label(cell.date, cell.count)"
          :aria-pressed="cell.date === selected"
          :aria-current="cell.date === today ? 'date' : undefined"
          @click="selected = cell.date"
        />
        <span
          class="pointer-events-none relative mb-1 grid size-6 place-items-center rounded-full text-xs font-medium"
          :class="cell.date === today ? 'bg-primary text-inverted' : cell.outside ? 'text-dimmed' : 'text-highlighted'"
          aria-hidden="true"
        >{{ Number(cell.date.slice(8)) }}</span>
        <div class="relative space-y-1" :class="{ 'opacity-60': cell.outside }">
          <BookingChip v-for="booking in cell.visible" :key="booking.id" :booking="booking" :timezone="timezone" />
        </div>
        <span v-if="cell.hidden" class="pointer-events-none relative mt-1 block px-1.5 text-xs font-medium text-muted" aria-hidden="true">+{{ cell.hidden }} more</span>
      </li>
    </ul>
  </div>
</template>
