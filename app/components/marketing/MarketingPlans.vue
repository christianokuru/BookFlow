<script setup lang="ts">
import type { PlanDto } from '#shared/types/api'
import { BOOKING_PAYMENTS } from '#shared/utils/features'
import { planPrice, YEAR_FREE_MONTHS } from '#shared/utils/plans'

const { data: plans, error, refresh } = await useFetch<PlanDto[]>('/api/plans', { key: 'plans' })
const { me } = useMe()

const limit = (max: number | null, one: string, many: string) =>
  max === null ? `Unlimited ${many}` : `${max} ${max === 1 ? one : many}`

function included(plan: PlanDto): string[] {
  return [
    `${limit(plan.maxBookingsPerMonth, 'booking', 'bookings')} a month`,
    limit(plan.maxServices, 'service', 'services'),
    limit(plan.maxStaff, 'staff calendar', 'staff calendars'),
    BOOKING_PAYMENTS && (plan.onlineFeeMinor ? `${formatMoney(plan.onlineFeeMinor)} per online customer payment` : 'No fee on online customer payments'),
    plan.features.teamMembers && 'Team logins with roles',
    plan.features.customBrandColor && 'Your brand colour on your page',
    plan.features.removeBranding && 'No BookFlow badge on your page'
  ].filter(line => line !== false)
}
</script>

<template>
  <div>
    <div v-if="error" class="glass">
      <AppErrorState message="We could not load the plans. Please try again." @retry="refresh()" />
    </div>
    <ul v-else class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <li v-for="plan in plans" :key="plan.id" class="glass flex flex-col p-6">
        <h3 class="font-semibold text-highlighted">{{ plan.name }}</h3>
        <p class="mt-1 text-sm text-muted">{{ plan.tagline }}</p>
        <p class="mt-5 flex items-baseline gap-1.5">
          <span class="text-3xl font-semibold tracking-tight text-highlighted tabular-nums">{{ formatMoney(plan.priceMinor, plan.currency) }}</span>
          <span class="text-sm text-muted">a month</span>
        </p>
        <p class="mt-1 text-sm text-muted">{{ plan.priceMinor ? `or ${formatMoney(planPrice(plan.priceMinor, 12), plan.currency)} a year` : 'for as long as you like' }}</p>
        <ul class="mt-6 mb-8 space-y-2.5 text-sm text-toned">
          <li v-for="line in included(plan)" :key="line" class="flex gap-2.5">
            <UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" /> {{ line }}
          </li>
        </ul>
        <UButton
          :to="me ? '/dashboard' : '/register'"
          :label="me ? 'Go to dashboard' : 'Start free'"
          :aria-label="me ? undefined : `Start free, ${plan.name} plan`"
          :color="plan.priceMinor ? 'neutral' : 'primary'"
          :variant="plan.priceMinor ? 'subtle' : 'solid'"
          block
          class="mt-auto min-h-11"
        />
      </li>
    </ul>
    <p class="mt-6 max-w-2xl text-sm text-muted">
      Every account starts on Free. Move up from your dashboard and pay by card or transfer, for a month or a year. A year comes with {{ YEAR_FREE_MONTHS }} months free.
    </p>
  </div>
</template>
