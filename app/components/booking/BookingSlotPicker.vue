<script setup lang="ts">
import type { AvailabilityDto, SlotDto } from '#shared/types/api'

/**
 * Month + time picker for free slots. `load` receives a local date range (one month at most)
 * and returns the availability; change `resetKey` when the service or staff member changes.
 */
const props = withDefaults(defineProps<{
  load: (range: { from: string, to: string }) => Promise<AvailabilityDto>
  timezone: string
  /** Local dates, inclusive. */
  minDate?: string
  maxDate?: string
  initialDate?: string
  resetKey?: string
}>(), { minDate: undefined, maxDate: undefined, initialDate: undefined, resetKey: '' })
const slot = defineModel<SlotDto | null>({ default: null })

const min = computed(() => props.minDate ?? todayInZone(props.timezone))
const startDate = () => props.initialDate && props.initialDate >= min.value ? props.initialDate : min.value

const month = ref(monthOf(startDate()))
const date = ref<string | null>(null)
const days = ref(new Map<string, SlotDto[]>())
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorMessage = ref('')

let requestId = 0
async function refresh(preferred?: string) {
  const id = ++requestId
  status.value = 'loading'
  try {
    const first = monthStart(month.value)
    const last = monthEnd(month.value)
    const { days: result } = await props.load({
      from: first < min.value ? min.value : first,
      to: props.maxDate && last > props.maxDate ? props.maxDate : last
    })
    // A slower answer for a previous month or service must not overwrite this one.
    if (id !== requestId) return
    days.value = new Map(result.filter(d => d.slots.length).map(d => [d.date, d.slots]))
    const keep = preferred ?? date.value
    date.value = keep && days.value.has(keep) ? keep : [...days.value.keys()].sort()[0] ?? null
    status.value = 'ready'
  } catch (error) {
    if (id !== requestId) return
    errorMessage.value = toApiError(error).message
    status.value = 'error'
  }
}

watch(month, () => refresh())
watch(date, (day) => {
  if (slot.value && (!day || dateInZone(slot.value.startsAt, props.timezone) !== day)) slot.value = null
})
watch(() => props.resetKey, () => {
  slot.value = null
  days.value = new Map()
  refresh()
})
onMounted(() => refresh(startDate()))
defineExpose({ refresh })

const groups = computed(() => {
  const slots = (date.value && days.value.get(date.value)) || []
  const hour = (s: SlotDto) => Number(formatTime(s.startsAt, props.timezone).slice(0, 2))
  return [
    { label: 'Morning', slots: slots.filter(s => hour(s) < 12) },
    { label: 'Afternoon', slots: slots.filter(s => hour(s) >= 12 && hour(s) < 17) },
    { label: 'Evening', slots: slots.filter(s => hour(s) >= 17) }
  ].filter(group => group.slots.length)
})
const hasNextMonth = computed(() => !props.maxDate || month.value < monthOf(props.maxDate))
const describe = (day: string) => {
  const count = days.value.get(day)?.length ?? 0
  return count ? `${count} ${count === 1 ? 'time' : 'times'} available` : 'unavailable'
}
</script>

<template>
  <div class="@container">
    <div class="grid gap-6 @lg:grid-cols-2">
      <AppMonthPicker
        v-model="date"
        v-model:month="month"
        :timezone="timezone"
        :min="min"
        :max="maxDate"
        :is-disabled="day => !days.has(day)"
        :describe="describe"
        :aria-busy="status === 'loading'"
        :class="{ 'opacity-60': status === 'loading' }"
      >
        <template #mark="{ day, selected }">
          <span v-if="days.has(day) && !selected" class="size-1 rounded-full bg-primary" />
        </template>
      </AppMonthPicker>

      <div class="min-w-0">
        <div v-if="status === 'loading' && !groups.length" class="grid grid-cols-3 gap-2 pt-10" aria-label="Loading available times">
          <USkeleton v-for="i in 9" :key="i" class="h-11" />
        </div>
        <AppErrorState v-else-if="status === 'error'" :message="errorMessage" @retry="refresh()" />
        <AppEmptyState v-else-if="!groups.length" icon="i-lucide-calendar-x" title="No free times this month">
          <UButton v-if="hasNextMonth" color="neutral" variant="subtle" label="See next month" @click="() => { month = addMonths(month, 1) }" />
        </AppEmptyState>
        <template v-else>
          <p class="mb-3 font-medium text-highlighted">{{ formatDate(date!, { weekday: 'long', day: 'numeric', month: 'long' }) }}</p>
          <div class="space-y-4">
            <div v-for="group in groups" :key="group.label" role="group" :aria-label="group.label">
              <p class="mb-2 text-xs text-muted">{{ group.label }}</p>
              <div class="grid grid-cols-3 gap-2">
                <button
                  v-for="item in group.slots"
                  :key="item.startsAt"
                  type="button"
                  :aria-pressed="slot?.startsAt === item.startsAt"
                  class="h-11 rounded-md border text-sm font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  :class="slot?.startsAt === item.startsAt
                    ? 'border-primary bg-primary text-inverted'
                    : 'border-default bg-elevated/50 text-highlighted hover:border-primary/60 hover:bg-primary/10'"
                  @click="slot = item"
                >
                  {{ formatTime(item.startsAt, timezone) }}
                </button>
              </div>
            </div>
          </div>
        </template>
        <p class="mt-4 text-xs text-muted">Times are in {{ timezone.replaceAll('_', ' ') }}.</p>
      </div>
    </div>
  </div>
</template>
