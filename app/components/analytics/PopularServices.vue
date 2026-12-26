<script setup lang="ts">
import type { AnalyticsDto } from '#shared/types/api'

const props = defineProps<{ services: AnalyticsDto['popularServices'], currency: string }>()
const most = computed(() => Math.max(1, ...props.services.map(s => s.bookings)))
</script>

<template>
  <AppPanel title="Popular services" description="By bookings, with money received in this period.">
    <AppEmptyState v-if="!services.length" icon="i-lucide-tag" title="No bookings in this period" />
    <ul v-else class="space-y-4">
      <li v-for="service in services" :key="service.serviceId">
        <div class="flex items-baseline justify-between gap-3 text-sm">
          <span class="min-w-0 truncate font-medium text-highlighted">{{ service.name }}</span>
          <span class="shrink-0 tabular-nums text-muted">{{ service.bookings }} {{ service.bookings === 1 ? 'booking' : 'bookings' }} · {{ formatMoney(service.revenueMinor, currency) }}</span>
        </div>
        <div class="mt-2 h-2 rounded-sm bg-elevated" aria-hidden="true">
          <div class="h-full rounded-e-sm bg-primary" :style="{ width: `${(service.bookings / most) * 100}%` }" />
        </div>
      </li>
    </ul>
  </AppPanel>
</template>
