<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { ServiceDto } from '#shared/types/api'
import { BOOKING_PAYMENTS } from '#shared/utils/features'

const props = defineProps<{ service: ServiceDto, currency: string, editable: boolean, isFirst: boolean, isLast: boolean }>()
const emit = defineEmits<{ edit: [], remove: [], move: [direction: -1 | 1], toggle: [active: boolean] }>()

const menu = computed<DropdownMenuItem[][]>(() => [
  [{ label: 'Edit', icon: 'i-lucide-pencil', onSelect: () => emit('edit') }],
  [{ label: 'Delete', icon: 'i-lucide-trash-2', color: 'error', onSelect: () => emit('remove') }]
])
const timing = computed(() => props.service.bufferMinutes
  ? `${formatDuration(props.service.durationMinutes)} + ${formatDuration(props.service.bufferMinutes)} buffer`
  : formatDuration(props.service.durationMinutes))
</script>

<template>
  <li class="flex gap-3 p-4 sm:items-center sm:gap-4 sm:px-5">
    <div v-if="editable" class="-ms-2 flex shrink-0 flex-col justify-center">
      <UButton :data-move="`up-${service.id}`" icon="i-lucide-chevron-up" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :disabled="isFirst" :aria-label="`Move ${service.name} up`" @click="emit('move', -1)" />
      <UButton :data-move="`down-${service.id}`" icon="i-lucide-chevron-down" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :disabled="isLast" :aria-label="`Move ${service.name} down`" @click="emit('move', 1)" />
    </div>

    <div class="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:gap-5" :class="{ 'opacity-60': !service.isActive }">
      <div class="flex min-w-0 flex-1 items-center gap-4">
        <div class="grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-default bg-elevated/60 sm:size-16">
          <img v-if="service.imageUrl" :src="service.imageUrl" alt="" loading="lazy" class="size-full object-cover">
          <UIcon v-else name="i-lucide-tag" class="size-5 text-dimmed" />
        </div>
        <div class="min-w-0">
          <p class="font-medium text-highlighted">{{ service.name }}</p>
          <p v-if="service.description" class="line-clamp-1 text-sm text-muted">{{ service.description }}</p>
          <p class="mt-1 flex items-center gap-1.5 text-xs text-muted">
            <UIcon name="i-lucide-clock" class="size-3.5 shrink-0" />{{ timing }}
          </p>
        </div>
      </div>
      <div class="shrink-0 sm:w-32 sm:text-end">
        <p class="font-semibold tabular-nums text-highlighted">{{ formatMoney(service.priceMinor, currency) }}</p>
        <p v-if="BOOKING_PAYMENTS" class="text-xs text-muted">{{ service.depositMinor ? `${formatMoney(service.depositMinor, currency)} deposit` : 'No deposit' }}</p>
      </div>
    </div>

    <div v-if="editable" class="flex shrink-0 flex-col items-center justify-between gap-2 sm:flex-row sm:gap-3">
      <USwitch class="order-last sm:order-first" :model-value="service.isActive" :aria-label="`${service.name} open for booking`" @update:model-value="emit('toggle', $event)" />
      <UDropdownMenu :items="menu" :content="{ align: 'end' }">
        <UButton icon="i-lucide-ellipsis-vertical" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Actions for ${service.name}`" />
      </UDropdownMenu>
    </div>
    <UBadge v-else-if="!service.isActive" label="Hidden" color="neutral" variant="subtle" class="self-center rounded-full" />
  </li>
</template>
