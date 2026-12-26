<script setup lang="ts">
import type { PublicBusinessDto } from '#shared/types/api'

/** The running total of what has been chosen so far. */
defineProps<{
  business: PublicBusinessDto
  service: PublicBusinessDto['services'][number]
  staffName: string | null
  startsAt: string | null
}>()
</script>

<template>
  <dl class="space-y-3 text-sm">
    <div>
      <dt class="text-muted">Service</dt>
      <dd class="font-medium text-highlighted">{{ service.name }}</dd>
      <dd class="text-muted">{{ formatDuration(service.durationMinutes) }}</dd>
    </div>
    <div v-if="staffName">
      <dt class="text-muted">With</dt>
      <dd class="font-medium text-highlighted">{{ staffName }}</dd>
    </div>
    <div>
      <dt class="text-muted">When</dt>
      <dd v-if="startsAt" class="font-medium text-highlighted">
        {{ formatInZone(startsAt, business.timezone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }},
        {{ formatInZone(startsAt, business.timezone, { hour: '2-digit', minute: '2-digit' }) }}
        <span class="block font-normal text-muted">{{ timezoneLabel(business.timezone) }}</span>
      </dd>
      <dd v-else class="text-dimmed">Not chosen yet</dd>
    </div>
    <div class="space-y-1.5 border-t border-default pt-3">
      <div class="flex justify-between gap-4">
        <dt class="text-muted">Price</dt>
        <dd class="font-semibold text-highlighted tabular-nums">{{ service.priceMinor ? formatMoney(service.priceMinor, business.currency) : 'Free' }}</dd>
      </div>
      <div v-if="service.depositMinor" class="flex justify-between gap-4">
        <dt class="text-muted">Deposit due</dt>
        <dd class="font-medium text-highlighted tabular-nums">{{ formatMoney(service.depositMinor, business.currency) }}</dd>
      </div>
    </div>
  </dl>
</template>
