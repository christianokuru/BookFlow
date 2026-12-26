<script setup lang="ts">
import type { DayScheduleDto } from '#shared/types/api'
import { WEEKDAYS } from '#shared/utils/constants'

const props = defineProps<{ hours: DayScheduleDto[], timezone: string }>()

// Fixed by the server so the highlighted day cannot differ during hydration.
const today = useState(`public-today:${props.timezone}`, () => todayInZone(props.timezone))
const todayWeekday = computed(() => weekdayOf(today.value))

const rows = computed(() => WEEKDAYS.map((day) => {
  const hours = props.hours.find(h => h.weekday === day.value)
  return {
    ...day,
    isToday: day.value === todayWeekday.value,
    text: hours ? `${minutesToTime(hours.opensAt)} – ${minutesToTime(hours.closesAt)}` : 'Closed',
    isClosed: !hours
  }
}))
</script>

<template>
  <div>
    <dl class="space-y-0.5 text-sm">
      <div
        v-for="row in rows"
        :key="row.value"
        class="-mx-2 flex justify-between rounded-lg px-2 py-1.5"
        :class="row.isToday ? 'bg-primary/10 font-medium' : ''"
      >
        <dt :class="row.isToday ? 'text-highlighted' : 'text-toned'">
          {{ row.label }}<span v-if="row.isToday" class="ms-1.5 text-xs font-normal text-primary">Today</span>
        </dt>
        <dd class="tabular-nums" :class="row.isClosed ? 'text-muted' : 'text-highlighted'">{{ row.text }}</dd>
      </div>
    </dl>
    <p class="mt-3 text-xs text-muted">{{ timezoneLabel(timezone) }}. Holidays may differ; the booking calendar is always up to date.</p>
  </div>
</template>
