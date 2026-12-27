<script setup lang="ts">
import type { AdminOverviewDto } from '#shared/types/api'
import type { VendorSegment } from '#shared/utils/constants'

useHead({ title: 'Overview' })
const { data: overview, error, refresh } = useFetch<AdminOverviewDto>('/api/admin/overview')
const totals = computed(() => overview.value?.totals)
const money = (minor: number) => formatMoney(minor, overview.value?.currency)

const tasks = computed(() => {
  if (!overview.value) return []
  const { segments, waitingVerifications, unfinishedPayments, failedEmails } = overview.value
  const group = (segment: VendorSegment, label: string) => ({ label, icon: SEGMENT_META[segment].icon, count: segments[segment], to: `/admin/vendors?segment=${segment}`, hint: SEGMENT_META[segment].description })
  return [
    { label: 'Verifications to review', icon: 'i-lucide-badge-check', count: waitingVerifications, to: '/admin/verifications', hint: 'They have paid and are waiting for you.' },
    group('ending', 'Plans to renew'),
    group('upgrade', 'Ready to upgrade'),
    { label: 'Payments not finished', icon: 'i-lucide-credit-card', count: unfinishedPayments, to: '/admin/payments?status=unfinished', hint: 'Opened the payment page but did not pay.' },
    group('quiet', 'Going quiet'),
    group('stuck', 'Never had a booking'),
    { label: 'Emails that failed', icon: 'i-lucide-mail-warning', count: failedEmails, to: null, hint: 'In the last 7 days. Check Resend.' }
  ].filter(task => task.count)
})

type Metric = 'incomeMinor' | 'bookings' | 'vendors'
const metric = ref<Metric>('bookings')
const METRICS: { label: string, value: Metric }[] = [{ label: 'Bookings', value: 'bookings' }, { label: 'Vendors', value: 'vendors' }, { label: 'Income', value: 'incomeMinor' }]
const points = computed(() => (overview.value?.trend ?? []).map(day => ({ label: formatDate(day.date, { day: 'numeric', month: 'short' }), value: day[metric.value] })))
const share = (vendors: number) => totals.value?.vendors ? vendors / totals.value.vendors * 100 : 0
</script>

<template>
  <div>
    <AppPageHeader title="Overview" description="How BookFlow is doing, across all vendors." />
    <AppPanel v-if="error"><AppErrorState :message="toApiError(error).message" @retry="refresh()" /></AppPanel>
    <div v-else class="space-y-4">
      <UAlert
        v-if="overview?.testMode" color="warning" variant="subtle" icon="i-lucide-flask-conical" title="Paystack is in test mode"
        :description="`Vendors cannot pay with real money yet. ${totals!.testIncomeMinor ? `${money(totals!.testIncomeMinor)} in test payments is not counted as income.` : ''}`"
      />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <AppStatCard label="Income" icon="i-lucide-wallet" accent="primary" :loading="!totals" :value="money(totals?.incomeMinor ?? 0)" :trend="totals && growth(totals.incomeMinor, totals.previousIncomeMinor)" :hint="`last 30 days · ${money(totals?.allIncomeMinor ?? 0)} in all`" />
        <AppStatCard label="Vendors" icon="i-lucide-store" :loading="!totals" :value="totals?.vendors ?? 0" :hint="`${totals?.newVendors ?? 0} joined in the last 30 days`" />
        <AppStatCard label="Active vendors" icon="i-lucide-activity" :loading="!totals" :value="totals?.activeVendors ?? 0" hint="had a booking in the last 30 days" />
        <AppStatCard label="New bookings" icon="i-lucide-calendar-check" :loading="!totals" :value="totals?.bookings ?? 0" :trend="totals && growth(totals.bookings, totals.previousBookings)" hint="last 30 days" />
      </div>

      <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <AppPanel title="Needs your attention" class="xl:order-2">
          <USkeleton v-if="!overview" class="h-40" />
          <AppEmptyState v-else-if="!tasks.length" icon="i-lucide-circle-check" title="All clear" description="Nothing is waiting for you." />
          <ul v-else class="-mx-2 space-y-1">
            <li v-for="task in tasks" :key="task.label">
              <component :is="task.to ? resolveComponent('NuxtLink') : 'div'" :to="task.to ?? undefined" class="flex min-h-14 items-center gap-3 rounded-md px-2 py-2" :class="{ 'hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-primary': task.to }">
                <UIcon :name="task.icon" class="size-5 shrink-0 text-primary" />
                <span class="min-w-0 flex-1">
                  <span class="block text-sm font-medium text-highlighted">{{ task.label }}</span>
                  <span class="block text-xs text-muted">{{ task.hint }}</span>
                </span>
                <UBadge :label="String(task.count)" color="primary" variant="subtle" class="rounded-full tabular-nums" />
              </component>
            </li>
          </ul>
        </AppPanel>
        <AppPanel title="Growth" description="Per day, last 30 days">
          <template #actions><AppSegmented v-model="metric" :items="METRICS" /></template>
          <USkeleton v-if="!overview" class="h-[13.75rem]" />
          <ChartArea v-else :points="points" :title="`${METRICS.find(m => m.value === metric)!.label} per day, last 30 days`" :format="metric === 'incomeMinor' ? money : undefined" />
        </AppPanel>
      </div>

      <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <AppPanel title="Newest vendors">
          <template #actions><UButton to="/admin/vendors" label="All vendors" color="neutral" variant="ghost" trailing-icon="i-lucide-arrow-right" /></template>
          <USkeleton v-if="!overview" class="h-40" />
          <AppEmptyState v-else-if="!overview.newest.length" icon="i-lucide-store" title="No vendors yet" />
          <AdminVendorList v-else :vendors="overview.newest" class="-mx-5 -mb-5 border-t border-default" />
        </AppPanel>
        <AppPanel title="Plans">
          <USkeleton v-if="!overview" class="h-40" />
          <ul v-else class="space-y-4">
            <li v-for="plan in overview.plans" :key="plan.id">
              <div class="flex justify-between text-sm"><span class="text-toned">{{ plan.name }}</span><span class="tabular-nums text-muted">{{ plan.vendors }}</span></div>
              <UProgress class="mt-2" :model-value="share(plan.vendors)" :color="plan.id === 'free' ? 'neutral' : 'primary'" :get-value-label="() => plan.name" :get-value-text="() => `${plan.vendors} vendors`" />
            </li>
          </ul>
        </AppPanel>
      </div>
    </div>
  </div>
</template>
