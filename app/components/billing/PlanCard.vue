<script setup lang="ts">
import type { PlanDto } from '#shared/types/api'
import { BOOKING_PAYMENTS } from '#shared/utils/features'
import { planPrice } from '#shared/utils/plans'

const props = defineProps<{ plan: PlanDto, months: number, state: 'current' | 'requested' | 'available', actionLabel: string, canChange: boolean, canRenew: boolean }>()
defineEmits<{ choose: [] }>()

const amount = (limit: number | null, one: string, many: string) => limit === null ? `Unlimited ${many}` : `${limit} ${limit === 1 ? one : many}`
const features = computed(() => [
  { label: amount(props.plan.maxBookingsPerMonth, 'booking a month', 'bookings a month'), included: true },
  { label: amount(props.plan.maxServices, 'service', 'services'), included: true },
  { label: amount(props.plan.maxStaff, 'staff calendar', 'staff calendars'), included: true },
  ...(BOOKING_PAYMENTS ? [{ label: props.plan.onlineFeeMinor ? `${formatMoney(props.plan.onlineFeeMinor)} per online payment` : 'No fee on online payments', included: true }] : []),
  { label: 'Team logins', included: props.plan.features.teamMembers },
  { label: 'Your own brand colour', included: props.plan.features.customBrandColor },
  { label: 'No BookFlow branding', included: props.plan.features.removeBranding }
])
</script>

<template>
  <li class="glass flex flex-col p-5" :class="{ 'glow-primary': state === 'current' }">
    <div class="flex items-center justify-between gap-2">
      <h3 class="font-semibold text-highlighted">{{ plan.name }}</h3>
      <UBadge v-if="state === 'current'" label="Current" color="primary" variant="subtle" class="rounded-full" />
      <UBadge v-else-if="state === 'requested'" label="Requested" color="warning" variant="subtle" class="rounded-full" />
    </div>
    <p class="mt-1 text-sm text-muted">{{ plan.tagline }}</p>
    <p class="mt-4 text-2xl font-semibold tracking-tight text-highlighted">
      {{ plan.priceMinor ? formatMoney(planPrice(plan.priceMinor, months), plan.currency) : 'Free' }}<span v-if="plan.priceMinor" class="ms-1.5 text-sm font-normal tracking-normal text-muted">{{ months === 12 ? 'a year' : 'a month' }}</span>
    </p>
    <p v-if="plan.priceMinor && months === 12" class="mt-1 text-sm text-success">You save {{ formatMoney(plan.priceMinor * 12 - planPrice(plan.priceMinor, 12), plan.currency) }}</p>
    <ul class="mt-4 mb-6 space-y-2 text-sm">
      <li v-for="feature in features" :key="feature.label" class="flex items-start gap-2" :class="feature.included ? 'text-toned' : 'text-dimmed'">
        <UIcon :name="feature.included ? 'i-lucide-check' : 'i-lucide-minus'" class="mt-0.5 size-4 shrink-0" :class="{ 'text-primary': feature.included }" />
        <span>{{ feature.label }}<span v-if="!feature.included" class="sr-only"> (not included)</span></span>
      </li>
    </ul>
    <UButton v-if="canChange && (state === 'available' || canRenew)" class="mt-auto" block color="neutral" variant="subtle" :label="actionLabel" @click="$emit('choose')" />
  </li>
</template>
