<script setup lang="ts">
import type { PublicBusinessDto } from '#shared/types/api'

defineProps<{ service: PublicBusinessDto['services'][number], currency: string, to: string | null }>()
</script>

<template>
  <li class="glass flex gap-4 p-3 sm:p-4">
    <img
      v-if="service.imageUrl"
      :src="service.imageUrl"
      width="112"
      height="112"
      loading="lazy"
      decoding="async"
      alt=""
      class="size-22 shrink-0 rounded-xl bg-elevated object-cover sm:size-28"
    >
    <div class="flex min-w-0 flex-1 flex-col" :class="{ 'ps-1': !service.imageUrl }">
      <h3 class="font-semibold text-highlighted">{{ service.name }}</h3>
      <p v-if="service.description" class="mt-1 line-clamp-3 text-sm text-muted">{{ service.description }}</p>
      <div class="mt-auto flex items-end justify-between gap-3 pt-3">
        <div class="min-w-0">
          <p class="font-semibold text-highlighted tabular-nums">{{ service.priceMinor ? formatMoney(service.priceMinor, currency) : 'Free' }}</p>
          <p class="mt-0.5 text-xs text-muted">
            {{ formatDuration(service.durationMinutes) }}<template v-if="service.depositMinor"> · {{ formatMoney(service.depositMinor, currency) }} deposit</template>
          </p>
        </div>
        <UButton v-if="to" :to="to" label="Book" :aria-label="`Book ${service.name}`" class="min-h-11 px-5" />
      </div>
    </div>
  </li>
</template>
