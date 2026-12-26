<script setup lang="ts">
import type { AvailabilityDto, SlotDto } from '#shared/types/api'

const props = defineProps<{
  /** Fetches open slots for an inclusive range of local dates. */
  load: (range: { from: string, to: string }) => Promise<AvailabilityDto>
  timezone: string
  maxAdvanceDays: number
}>()
/** Start of the chosen slot, as an ISO instant. */
const model = defineModel<string | null>({ required: true })

const WEEKDAY_INITIALS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const DAY_PARTS = [
  { label: 'Morning', icon: 'i-lucide-sunrise', until: 12 },
  { label: 'Afternoon', icon: 'i-lucide-sun', until: 17 },
  { label: 'Evening', icon: 'i-lucide-moon', until: 24 }
]
/** How far the first load looks ahead when the current month is already full. */
const MONTHS_TO_TRY = 3

const today = ref('')
const month = ref('')
const date = ref<string | null>(null)
const slotsByDate = shallowRef(new Map<string, SlotDto[]>())
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorMessage = ref('')
const visitorTimezone = ref<string | null>(null)
const timesRef = useTemplateRef<HTMLElement>('times')

const lastDate = computed(() => addDays(today.value, props.maxAdvanceDays))
const hasPrevious = computed(() => !!month.value && month.value > monthOf(today.value))
const hasNext = computed(() => !!month.value && month.value < monthOf(lastDate.value))
const daySlots = computed(() => (date.value && slotsByDate.value.get(date.value)) || [])
const monthHasSlots = computed(() => slotsByDate.value.size > 0)

/** Monday-first cells; blanks before the 1st are null. */
const cells = computed<(string | null)[]>(() => {
  const first = monthStart(month.value)
  const length = Number(monthEnd(month.value).slice(8))
  return [...Array<null>(weekdayOf(first) - 1).fill(null), ...Array.from({ length }, (_, i) => addDays(first, i))]
})

const groups = computed(() => {
  let from = 0
  return DAY_PARTS.map((part) => {
    const slots = daySlots.value.filter((slot) => {
      const hour = Number(formatInZone(slot.startsAt, props.timezone, { hour: '2-digit', hourCycle: 'h23' }))
      return hour >= from && hour < part.until
    })
    from = part.until
    return { ...part, slots }
  }).filter(part => part.slots.length)
})

const showsTimezoneNote = computed(() => {
  const sample = daySlots.value[0]
  return !!sample && !!visitorTimezone.value && time(sample.startsAt) !== time(sample.startsAt, visitorTimezone.value)
})

const time = (iso: string, zone = props.timezone) => formatInZone(iso, zone, { hour: '2-digit', minute: '2-digit' })

function dayLabel(day: string) {
  const count = slotsByDate.value.get(day)?.length ?? 0
  const name = formatDate(day, { weekday: 'long', day: 'numeric', month: 'long' })
  return `${name}, ${count === 0 ? 'no times' : count === 1 ? '1 time' : `${count} times`} available`
}

let latestRequest = 0
/** Loads a month and returns whether anything is open in it, or null when superseded or failed. */
async function show(target: string): Promise<boolean | null> {
  const request = ++latestRequest
  month.value = target
  date.value = null
  slotsByDate.value = new Map()
  status.value = 'loading'
  const first = monthStart(target)
  const last = monthEnd(target)
  try {
    const { days } = await props.load({
      from: first < today.value ? today.value : first,
      to: last > lastDate.value ? lastDate.value : last
    })
    if (request !== latestRequest) return null
    slotsByDate.value = new Map(days.filter(day => day.slots.length).map(day => [day.date, day.slots]))
    status.value = 'ready'
    return monthHasSlots.value
  } catch (error) {
    if (request !== latestRequest) return null
    errorMessage.value = toApiError(error).message
    status.value = 'error'
    return null
  }
}

function pickDate(day: string) {
  date.value = day
  model.value = null
  nextTick(() => timesRef.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
}

const firstOpenDate = () => [...slotsByDate.value.keys()].sort()[0] ?? null

async function changeMonth(by: number) {
  model.value = null
  if (await show(addMonths(month.value, by))) date.value = firstOpenDate()
}

/** Opens on the chosen slot if it is still free, otherwise on the first day with an opening. */
async function start() {
  today.value = todayInZone(props.timezone)
  const chosenDate = model.value && dateInZone(model.value, props.timezone)
  let target = chosenDate && chosenDate >= today.value ? monthOf(chosenDate) : monthOf(today.value)

  for (let attempt = 0; attempt < MONTHS_TO_TRY; attempt++) {
    const found = await show(target)
    if (found === null) return
    if (found || !hasNext.value) break
    target = addMonths(target, 1)
  }

  const slotStillFree = chosenDate && slotsByDate.value.get(chosenDate)?.some(slot => slot.startsAt === model.value)
  if (!slotStillFree) model.value = null
  date.value = slotStillFree ? chosenDate : firstOpenDate()
}

onMounted(() => {
  visitorTimezone.value = Intl.DateTimeFormat().resolvedOptions().timeZone
  start()
})
</script>

<template>
  <div class="grid gap-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
    <div>
      <div class="mb-3 flex items-center justify-between">
        <h3 class="font-semibold text-highlighted" aria-live="polite">
          {{ month ? formatDate(monthStart(month), { month: 'long', year: 'numeric' }) : 'Loading dates' }}
        </h3>
        <div class="flex gap-1.5">
          <UButton icon="i-lucide-chevron-left" color="neutral" variant="subtle" class="size-11 justify-center" aria-label="Previous month" :disabled="!hasPrevious" @click="changeMonth(-1)" />
          <UButton icon="i-lucide-chevron-right" color="neutral" variant="subtle" class="size-11 justify-center" aria-label="Next month" :disabled="!hasNext" @click="changeMonth(1)" />
        </div>
      </div>

      <div class="grid grid-cols-7 gap-1 text-center text-xs text-muted" aria-hidden="true">
        <span v-for="name in WEEKDAY_INITIALS" :key="name" class="py-1.5">{{ name }}</span>
      </div>
      <!-- Six rows are always reserved so the page does not jump between months. -->
      <div class="grid min-h-[18.25rem] auto-rows-[2.875rem] grid-cols-7 gap-1" :aria-busy="status === 'loading'">
        <template v-if="month">
          <template v-for="(day, index) in cells" :key="day ?? `blank-${index}`">
            <span v-if="!day" />
            <button
              v-else
              type="button"
              class="relative grid place-items-center rounded-lg border text-sm tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="[
                day === date
                  ? 'border-primary bg-primary font-semibold text-inverted'
                  : slotsByDate.has(day)
                    ? 'cursor-pointer border-default bg-elevated/70 font-medium text-highlighted hover:border-primary/60 hover:bg-primary/10'
                    : 'border-transparent text-dimmed',
                { 'animate-pulse': status === 'loading' && day >= today && day <= lastDate }
              ]"
              :disabled="!slotsByDate.has(day)"
              :aria-label="dayLabel(day)"
              :aria-pressed="day === date"
              @click="pickDate(day)"
            >
              {{ Number(day.slice(8)) }}
              <span v-if="day === today" class="absolute bottom-1.5 h-0.5 w-3 rounded-full bg-current opacity-70" />
            </button>
          </template>
        </template>
        <USkeleton v-for="n in month ? 0 : 35" :key="n" class="rounded-lg" />
      </div>
    </div>

    <div ref="times" class="min-h-48 scroll-mb-28 scroll-mt-4">
      <AppErrorState v-if="status === 'error'" :message="errorMessage" @retry="start" />

      <div v-else-if="status === 'loading'" role="status" aria-label="Loading available times">
        <USkeleton class="mb-4 h-5 w-40" />
        <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3">
          <USkeleton v-for="n in 8" :key="n" class="h-11 rounded-lg" />
        </div>
      </div>

      <div v-else-if="!monthHasSlots" class="rounded-xl border border-dashed border-accented p-6 text-center">
        <p class="font-medium text-highlighted">Nothing free in {{ formatDate(monthStart(month), { month: 'long' }) }}</p>
        <p class="mt-1 text-sm text-muted">
          {{ hasNext ? 'There may be openings next month.' : 'This is as far ahead as bookings go right now. Check back later.' }}
        </p>
        <UButton v-if="hasNext" class="mt-4 min-h-11" color="neutral" variant="subtle" label="See next month" trailing-icon="i-lucide-arrow-right" @click="changeMonth(1)" />
      </div>

      <template v-else-if="date">
        <h3 class="font-semibold text-highlighted">{{ formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' }) }}</h3>
        <p class="mt-0.5 text-sm text-muted">Times are in {{ timezoneLabel(timezone) }}.</p>
        <p v-if="showsTimezoneNote && visitorTimezone" class="mt-3 flex gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-toned">
          <UIcon name="i-lucide-globe" class="mt-0.5 size-4 shrink-0 text-warning" />
          <span>Your device is on {{ timezoneLabel(visitorTimezone) }}. {{ time(daySlots[0]!.startsAt) }} here is {{ time(daySlots[0]!.startsAt, visitorTimezone) }} for you.</span>
        </p>
        <div v-for="group in groups" :key="group.label" role="group" :aria-label="group.label" class="mt-5">
          <h4 class="mb-2 flex items-center gap-2 text-sm text-muted">
            <UIcon :name="group.icon" class="size-4" /> {{ group.label }}
          </h4>
          <div class="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-3">
            <button
              v-for="slot in group.slots"
              :key="slot.startsAt"
              type="button"
              class="h-11 cursor-pointer rounded-lg border text-sm font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              :class="slot.startsAt === model
                ? 'border-primary bg-primary text-inverted'
                : 'border-default bg-elevated/70 text-highlighted hover:border-primary/60 hover:bg-primary/10'"
              :aria-pressed="slot.startsAt === model"
              @click="model = slot.startsAt"
            >
              {{ time(slot.startsAt) }}
            </button>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
