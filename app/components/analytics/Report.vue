<script setup lang="ts">
import type { z } from 'zod'
import type { AnalyticsDto } from '#shared/types/api'
import { analyticsQuery } from '#shared/schemas/payment'
import { WEEKDAYS } from '#shared/utils/constants'
import { formatLocalDate } from '~/utils/zoned'

type Query = z.output<typeof analyticsQuery>
type Metric = 'bookings' | 'revenue'

const { api } = useBusiness()
const route = useRoute()
const router = useRouter()

/** The range lives in the URL; a hand-edited, invalid one falls back to the default. */
const query = computed<Query>(() => {
  const { range, from, to } = route.query
  const parsed = analyticsQuery.safeParse({ range, from, to })
  return parsed.success ? parsed.data : { range: 'last_30_days' }
})
const setQuery = (value: Query) => router.replace({ query: { ...value } })

const { data, status, error, refresh } = useFetch<AnalyticsDto>(() => `${api.value}/analytics`, { query })

const metric = ref<Metric>('bookings')
const METRICS = [{ value: 'bookings', label: 'Bookings' }, { value: 'revenue', label: 'Revenue' }] as const

const currency = computed(() => data.value?.currency ?? 'NGN')
const money = (minor: number) => formatMoney(minor, currency.value)
const compactMoney = (minor: number) => new Intl.NumberFormat('en', { style: 'currency', currency: currency.value, currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 1 }).format(toMajor(minor))
const percent = (fraction: number) => new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: 1 }).format(fraction)

/** Growth from zero has no meaningful percentage, so the hint carries the comparison instead. */
const change = (current: number, previous: number) => previous > 0 ? (current - previous) / previous : null
const periodLabel = computed(() => {
  if (!data.value) return ''
  const { from, to } = data.value
  return from === to ? formatLocalDate(from) : `${formatLocalDate(from, { day: 'numeric', month: 'short' })} – ${formatLocalDate(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
})

const headline = computed(() => {
  const totals = data.value?.totals
  if (!totals) return []
  return [
    { label: 'Bookings', value: totals.bookings, icon: 'i-lucide-calendar-days', trend: change(totals.bookings, totals.previousBookings), hint: `${totals.previousBookings} in the previous period` },
    { label: 'Revenue received', value: money(totals.revenueMinor), icon: 'i-lucide-wallet', trend: change(totals.revenueMinor, totals.previousRevenueMinor), hint: `${money(totals.previousRevenueMinor)} in the previous period`, accent: 'primary' as const },
    { label: 'Outstanding', value: money(totals.outstandingMinor), icon: 'i-lucide-scale', hint: 'For appointments in this period' },
    { label: 'New customers', value: totals.newCustomers, icon: 'i-lucide-user-plus', hint: 'Added in this period' }
  ]
})
const outcomes = computed(() => {
  const totals = data.value?.totals
  if (!totals) return []
  return [
    { label: 'Completed', value: totals.completed },
    { label: 'Cancelled', value: `${totals.cancelled} (${percent(totals.cancellationRate)})` },
    { label: 'No-shows', value: totals.noShows },
    { label: 'Upcoming from now', value: totals.upcoming }
  ]
})
const trendPoints = computed(() => data.value?.trend.map(day => ({
  label: formatLocalDate(day.date, { day: 'numeric', month: 'short' }),
  value: metric.value === 'bookings' ? day.bookings : day.revenueMinor
})) ?? [])
const weekdayPoints = computed(() => data.value?.byWeekday.map(day => ({
  label: WEEKDAYS[day.weekday - 1]!.short,
  value: day.bookings
})) ?? [])
const hasTrend = computed(() => trendPoints.value.some(point => point.value !== 0))
</script>

<template>
  <div>
    <AppPageHeader title="Analytics" :description="data ? `${periodLabel}, compared with the ${data.trend.length === 1 ? 'day' : `${data.trend.length} days`} before.` : 'How your business is doing.'" />
    <AnalyticsRangePicker :query="query" @change="setQuery" />

    <AppPanel v-if="error">
      <AppErrorState :message="toApiError(error).message" @retry="refresh()" />
    </AppPanel>
    <div v-else-if="!data" class="space-y-6" role="status" aria-label="Loading">
      <div class="grid grid-cols-2 gap-3 xl:grid-cols-4"><USkeleton v-for="n in 4" :key="n" class="h-28 rounded-2xl" /></div>
      <USkeleton class="h-80 rounded-2xl" />
    </div>

    <div v-else class="space-y-6 transition-opacity" :class="{ 'opacity-60': status === 'pending' }" :aria-busy="status === 'pending'">
      <div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <AppStatCard v-for="card in headline" :key="card.label" v-bind="card" />
      </div>

      <dl class="glass grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-4">
        <div v-for="outcome in outcomes" :key="outcome.label" class="px-5 py-4">
          <dt class="text-sm text-muted">{{ outcome.label }}</dt>
          <dd class="mt-0.5 text-lg font-semibold tabular-nums text-highlighted">{{ outcome.value }}</dd>
        </div>
      </dl>

      <div class="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <AppPanel accent="primary" title="Trend" :description="metric === 'bookings' ? 'Bookings by appointment day.' : 'Payments minus refunds, by day received.'">
          <template #actions>
            <div role="group" aria-label="Measure" class="flex gap-1">
              <UButton v-for="option in METRICS" :key="option.value" :label="option.label" size="sm" color="neutral" :variant="metric === option.value ? 'subtle' : 'ghost'" :aria-pressed="metric === option.value" @click="() => { metric = option.value }" />
            </div>
          </template>
          <ChartArea v-if="hasTrend" :points="trendPoints" :title="metric === 'bookings' ? 'Bookings per day' : 'Revenue per day'" :format="metric === 'bookings' ? undefined : money" :axis-format="metric === 'bookings' ? undefined : compactMoney" :height="260" />
          <AppEmptyState v-else icon="i-lucide-chart-spline" :title="metric === 'bookings' ? 'No bookings in this period' : 'No money received in this period'" />
        </AppPanel>
        <AppPanel accent="secondary" title="Busiest days" description="Bookings by weekday.">
          <ChartBars v-if="data.totals.bookings" :points="weekdayPoints" title="Bookings by weekday" :height="260" />
          <AppEmptyState v-else icon="i-lucide-chart-column" title="No bookings in this period" />
        </AppPanel>
      </div>

      <div class="grid items-start gap-6 lg:grid-cols-2">
        <AnalyticsPopularServices :services="data.popularServices" :currency="data.currency" />
        <AppPanel title="Newest customers" description="The latest people added.">
          <template #actions>
            <UButton to="/dashboard/customers" size="sm" color="neutral" variant="ghost" label="View all" />
          </template>
          <AppEmptyState v-if="!data.recentCustomers.length" icon="i-lucide-users" title="No customers yet" />
          <ul v-else class="-mx-2 -my-1">
            <li v-for="customer in data.recentCustomers" :key="customer.id">
              <NuxtLink :to="`/dashboard/customers/${customer.id}`" class="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-elevated/50 focus-visible:outline-2 focus-visible:outline-primary">
                <UAvatar :alt="customer.name" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-sm font-medium text-highlighted">{{ customer.name }}</span>
                  <span class="block truncate text-xs text-muted">{{ customer.email ?? 'No email' }}</span>
                </span>
                <span class="shrink-0 text-xs text-muted">{{ formatInZone(customer.createdAt, data.timezone, { day: 'numeric', month: 'short' }) }}</span>
              </NuxtLink>
            </li>
          </ul>
        </AppPanel>
      </div>
    </div>
  </div>
</template>
