<script setup lang="ts">
/** Compact month grid for picking a local date. The `mark` slot draws a hint under each day. */
const props = defineProps<{
  timezone: string
  min?: string
  max?: string
  isDisabled?: (date: string) => boolean
  /** Extra words for screen readers, e.g. "3 bookings". */
  describe?: (date: string) => string
}>()
const month = defineModel<string>('month', { required: true })
const date = defineModel<string | null>({ default: null })

const today = computed(() => todayInZone(props.timezone))
const days = computed(() => monthDates(month.value))
const canGoBack = computed(() => !props.min || month.value > monthOf(props.min))
const canGoForward = computed(() => !props.max || month.value < monthOf(props.max))

const outOfRange = (day: string) => Boolean((props.min && day < props.min) || (props.max && day > props.max))
const disabled = (day: string) => outOfRange(day) || Boolean(props.isDisabled?.(day))
const label = (day: string) => [
  formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' }),
  day === today.value && 'today',
  props.describe?.(day)
].filter(Boolean).join(', ')
</script>

<template>
  <div>
    <div class="mb-2 flex items-center justify-between">
      <p class="font-medium text-highlighted" aria-live="polite">{{ formatDate(monthStart(month), { month: 'long', year: 'numeric' }) }}</p>
      <div class="flex gap-1">
        <UButton icon="i-lucide-chevron-left" color="neutral" variant="ghost" aria-label="Previous month" :disabled="!canGoBack" @click="() => { month = addMonths(month, -1) }" />
        <UButton icon="i-lucide-chevron-right" color="neutral" variant="ghost" aria-label="Next month" :disabled="!canGoForward" @click="() => { month = addMonths(month, 1) }" />
      </div>
    </div>
    <div class="grid grid-cols-7 gap-y-1 text-center">
      <span v-for="weekday in WEEKDAYS" :key="weekday.value" class="pb-1 text-xs text-muted">{{ weekday.short }}</span>
      <template v-for="day in days" :key="day">
        <span v-if="monthOf(day) !== month" />
        <button
          v-else
          type="button"
          :disabled="disabled(day)"
          :aria-label="label(day)"
          :aria-pressed="day === date"
          :aria-current="day === today ? 'date' : undefined"
          class="relative mx-auto grid size-11 max-w-full place-items-center rounded-md text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:font-normal disabled:text-dimmed"
          :class="day === date
            ? 'bg-primary text-inverted'
            : ['text-highlighted enabled:hover:bg-accented', day === today && 'ring ring-inset ring-accented']"
          @click="date = day"
        >
          {{ Number(day.slice(8)) }}
          <span class="absolute bottom-1.5 flex h-1 gap-0.5"><slot name="mark" :day="day" :selected="day === date" /></span>
        </button>
      </template>
    </div>
  </div>
</template>
