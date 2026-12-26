<script setup lang="ts">
import type { AnalyticsDto } from '#shared/types/api'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Overview' })

const { me } = useMe()
const { api, business, can } = useBusiness()
const { openNewBooking } = useNewBooking()

const timezone = computed(() => business.value!.timezone)
const currency = computed(() => business.value!.currency)
const today = todayInZone(timezone.value)
const week = weekDates(today)
const canSeeAnalytics = can('analytics:read')

const greeting = computed(() => {
  const hour = Number(formatTime(new Date().toISOString(), timezone.value).slice(0, 2))
  return `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${me.value?.user.name.split(' ')[0]}`
})

const { byDate, status: weekStatus, error: weekError, refresh: refreshWeek } = useBookingRange('week', { from: week[0]!, to: week[6]! })
const agenda = computed(() => byDate.value.get(today) ?? [])

const { data: analytics, error: analyticsError, refresh: refreshAnalytics } = useFetch<AnalyticsDto>(() => `${api.value}/analytics`, {
  query: { range: 'last_30_days' },
  immediate: canSeeAnalytics
})
const totals = computed(() => analytics.value?.totals)
const change = (now?: number, before?: number) => now === undefined || !before ? null : (now - before) / before

const metric = ref<'bookings' | 'revenue'>('bookings')
const compactMoney = (minor: number) => new Intl.NumberFormat('en', { style: 'currency', currency: currency.value, currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100)
const growth = computed(() => (analytics.value?.trend ?? []).map(day => ({
  label: formatDate(day.date, { day: 'numeric', month: 'short' }),
  value: metric.value === 'bookings' ? day.bookings : day.revenueMinor
})))
const weekdays = computed(() => WEEKDAYS.map(({ value, short }) => ({
  label: short,
  value: analytics.value?.byWeekday.find(d => d.weekday === value)?.bookings ?? 0
})))
</script>

<template>
  <div>
    <AppPageHeader :title="greeting" :description="formatDate(today, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })" />
    <AppSetupChecklist v-if="can('business:update')" />

    <!-- On phones the two columns dissolve and `order` puts today's agenda right after the figures. -->
    <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="contents xl:block xl:min-w-0 xl:space-y-4">
        <div v-if="canSeeAnalytics && !analyticsError" class="order-1 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          <AppStatCard label="Bookings" icon="i-lucide-calendar-check" accent="primary" :loading="!totals" :value="totals?.bookings ?? 0" :trend="change(totals?.bookings, totals?.previousBookings)" hint="last 30 days" />
          <AppStatCard label="Revenue" icon="i-lucide-wallet" :loading="!totals" :value="formatMoney(totals?.revenueMinor ?? 0, currency)" :trend="change(totals?.revenueMinor, totals?.previousRevenueMinor)" hint="last 30 days" />
          <AppStatCard label="New customers" icon="i-lucide-user-plus" :loading="!totals" :value="totals?.newCustomers ?? 0" hint="last 30 days" />
          <AppStatCard label="Outstanding" icon="i-lucide-hourglass" :loading="!totals" :value="formatMoney(totals?.outstandingMinor ?? 0, currency)" hint="still to collect" />
        </div>

        <AppPanel title="This week" class="order-3">
          <template #actions>
            <UButton to="/dashboard/calendar" label="Calendar" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-right" />
          </template>
          <AppErrorState v-if="weekError" :message="toApiError(weekError).message" @retry="refreshWeek()" />
          <USkeleton v-else-if="weekStatus !== 'success'" class="h-24 rounded-md md:h-44" />
          <BookingWeekStrip v-else :date="today" :timezone="timezone" :bookings="byDate" />
        </AppPanel>

        <div v-if="canSeeAnalytics && analyticsError" class="glass order-4"><AppErrorState :message="toApiError(analyticsError).message" @retry="refreshAnalytics()" /></div>
        <div v-else-if="canSeeAnalytics" class="order-4 grid gap-4 lg:grid-cols-2">
          <AppPanel title="Appointments growth" description="Last 30 days" accent="primary">
            <template #actions>
              <AppSegmented v-model="metric" :items="[{ label: 'Bookings', value: 'bookings' }, { label: 'Revenue', value: 'revenue' }]" />
            </template>
            <USkeleton v-if="!analytics" class="h-[13.75rem]" />
            <ChartArea
              v-else
              :points="growth"
              :title="metric === 'bookings' ? 'Bookings per day, last 30 days' : 'Revenue per day, last 30 days'"
              :format="metric === 'bookings' ? undefined : value => formatMoney(value, currency)"
              :axis-format="metric === 'bookings' ? undefined : compactMoney"
            />
          </AppPanel>
          <AppPanel title="Busiest days" description="By weekday, last 30 days" accent="secondary">
            <USkeleton v-if="!analytics" class="h-[13.75rem]" />
            <ChartBars v-else :points="weekdays" title="Bookings by weekday, last 30 days" color="secondary" />
          </AppPanel>
        </div>
      </div>

      <div class="contents xl:block xl:space-y-4">
        <AppPanel title="Today’s agenda" class="order-2" :description="agenda.length ? `${agenda.length} ${agenda.length === 1 ? 'appointment' : 'appointments'}, from ${formatTime(agenda[0]!.startsAt, timezone)}` : undefined">
          <AppErrorState v-if="weekError" :message="toApiError(weekError).message" @retry="refreshWeek()" />
          <BookingAgenda v-else :bookings="agenda" :timezone="timezone" :loading="weekStatus !== 'success'" empty-title="Nothing booked today">
            <template #empty>
              <UButton v-if="can('bookings:write')" label="New booking" color="neutral" variant="subtle" icon="i-lucide-plus" @click="openNewBooking({ date: today })" />
            </template>
          </BookingAgenda>
        </AppPanel>

        <AppPanel v-if="analytics" title="Recent customers" class="order-5">
          <template #actions>
            <UButton to="/dashboard/customers" label="All" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-right" />
          </template>
          <AppEmptyState v-if="!analytics.recentCustomers.length" icon="i-lucide-users" title="No customers yet" description="People appear here after their first booking." />
          <ul v-else class="-mx-2 space-y-1">
            <li v-for="customer in analytics.recentCustomers.slice(0, 5)" :key="customer.id">
              <NuxtLink :to="`/dashboard/customers/${customer.id}`" class="flex min-h-12 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-primary">
                <UAvatar :alt="customer.name" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium text-highlighted">{{ customer.name }}</span>
                  <span class="block truncate text-xs text-muted">{{ customer.email ?? 'No email' }}</span>
                </span>
                <span class="shrink-0 text-xs text-muted">{{ formatInZone(customer.createdAt, timezone, { day: 'numeric', month: 'short' }) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </AppPanel>
      </div>
    </div>
  </div>
</template>
