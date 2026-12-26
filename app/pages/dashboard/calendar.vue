<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Calendar' })

const { business, can } = useBusiness()
const { openNewBooking } = useNewBooking()
const route = useRoute()
const router = useRouter()
const timezone = computed(() => business.value!.timezone)
const today = computed(() => todayInZone(timezone.value))

const LEGEND = (['pending', 'confirmed', 'completed', 'no_show'] as const).map(status => BOOKING_STATUS_META[status])

const view = computed({
  get: () => route.query.view === 'week' ? 'week' : 'month',
  set: value => router.replace({ query: { ...route.query, view: value === 'week' ? 'week' : undefined } })
})
const date = computed({
  get: () => isLocalDate(route.query.date) ? route.query.date : today.value,
  set: value => router.replace({ query: { ...route.query, date: value === today.value ? undefined : value } })
})
/** Moving to another month selects today there, or its first day. */
const month = computed({
  get: () => monthOf(date.value),
  set: (value) => { date.value = value === monthOf(today.value) ? today.value : monthStart(value) }
})
const staffId = ref<string | null>(null)

/** Whole weeks around the month, which always include the selected week: switching views never refetches. */
const range = computed(() => {
  const dates = monthDates(month.value)
  return { from: dates[0]!, to: dates.at(-1)!, staffId: staffId.value ?? undefined }
})
const { byDate, status, error, refresh } = useBookingRange('calendar', range)
const loading = computed(() => status.value === 'pending')

const agenda = computed(() => byDate.value.get(date.value) ?? [])
const title = computed(() => {
  if (view.value === 'month') return formatDate(date.value, { month: 'long', year: 'numeric' })
  const week = weekDates(date.value)
  const sameMonth = monthOf(week[0]!) === monthOf(week[6]!)
  return `${formatDate(week[0]!, sameMonth ? { day: 'numeric' } : { day: 'numeric', month: 'short' })}–${formatDate(week[6]!, { day: 'numeric', month: 'short', year: 'numeric' })}`
})

function step(direction: 1 | -1) {
  if (view.value === 'week') date.value = addDays(date.value, 7 * direction)
  else month.value = addMonths(month.value, direction)
}
const describe = (day: string) => {
  const count = byDate.value.get(day)?.length ?? 0
  return `${count} ${count === 1 ? 'booking' : 'bookings'}`
}
</script>

<template>
  <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
    <h1 class="sr-only">Calendar</h1>

    <section class="glass hidden min-w-0 p-5 lg:block" aria-label="Bookings calendar">
      <div class="mb-5 flex flex-wrap items-center gap-2">
        <h2 class="me-auto text-2xl font-semibold tracking-tight text-highlighted" aria-live="polite">{{ title }}</h2>
        <BookingStaffSelect v-model="staffId" any-label="All staff" :active-only="false" aria-label="Staff" class="w-44" />
        <AppSegmented v-model="view" :items="[{ label: 'Month', value: 'month' }, { label: 'Week', value: 'week' }]" class="w-40" />
        <UButton label="Today" color="neutral" variant="subtle" :disabled="date === today" @click="() => { date = today }" />
        <UButton icon="i-lucide-chevron-left" color="neutral" variant="subtle" :aria-label="view === 'week' ? 'Previous week' : 'Previous month'" @click="step(-1)" />
        <UButton icon="i-lucide-chevron-right" color="neutral" variant="subtle" :aria-label="view === 'week' ? 'Next week' : 'Next month'" @click="step(1)" />
      </div>
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <div v-else class="transition-opacity" :class="{ 'opacity-60': loading }" :aria-busy="loading">
        <BookingMonthGrid v-if="view === 'month'" v-model="date" :month="month" :timezone="timezone" :bookings="byDate" />
        <BookingWeekGrid v-else v-model="date" :date="date" :timezone="timezone" :bookings="byDate" />
      </div>
      <ul class="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted">
        <li v-for="item in LEGEND" :key="item.label" class="flex items-center gap-1.5"><span class="size-2 rounded-full" :class="item.bar" />{{ item.label }}</li>
      </ul>
    </section>

    <div class="glass p-3 lg:hidden">
      <AppMonthPicker v-model:month="month" :model-value="date" :timezone="timezone" :describe="describe" :class="{ 'opacity-60': loading }" @update:model-value="date = $event ?? today">
        <template #mark="{ day, selected }">
          <span v-for="booking in byDate.get(day)?.slice(0, 3)" :key="booking.id" class="size-1 rounded-full" :class="selected ? 'bg-default' : BOOKING_STATUS_META[booking.status].bar" />
        </template>
      </AppMonthPicker>
    </div>

    <AppPanel :title="date === today ? 'Today’s agenda' : 'Agenda'" :description="formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })">
      <template v-if="can('bookings:write') && date >= today" #actions>
        <UButton icon="i-lucide-plus" color="neutral" variant="subtle" aria-label="New booking on this day" @click="openNewBooking({ date })" />
      </template>
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <BookingAgenda v-else :bookings="agenda" :timezone="timezone" :loading="loading && !byDate.size" empty-title="Nothing booked" :empty-description="date < today ? 'There were no appointments on this day.' : 'This day is free.'" />
    </AppPanel>
  </div>
</template>
