<script setup lang="ts">
import type { z } from 'zod'
import { analyticsQuery } from '#shared/schemas/payment'

type Query = z.output<typeof analyticsQuery>
const props = defineProps<{ query: Query }>()
const emit = defineEmits<{ change: [query: Query] }>()

const PRESETS = [
  { value: 'today', label: 'Today' },
  { value: 'last_7_days', label: '7 days' },
  { value: 'last_30_days', label: '30 days' },
  { value: 'this_month', label: 'This month' },
  { value: 'custom', label: 'Custom' }
] as const

const customOpen = ref(props.query.range === 'custom')
const dates = reactive({ from: props.query.from ?? '', to: props.query.to ?? '' })
const problem = ref<string | null>(null)

function choose(range: Query['range']) {
  customOpen.value = range === 'custom'
  if (range !== 'custom') emit('change', { range })
}
function applyCustom() {
  const parsed = analyticsQuery.safeParse({ range: 'custom', from: dates.from || undefined, to: dates.to || undefined })
  problem.value = parsed.success ? null : parsed.error.issues[0]!.message
  if (parsed.success) emit('change', parsed.data)
}
const isActive = (range: Query['range']) => customOpen.value ? range === 'custom' : range === props.query.range
</script>

<template>
  <div class="mb-6 space-y-3">
    <div role="group" aria-label="Date range" class="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      <UButton
        v-for="preset in PRESETS"
        :key="preset.value"
        :label="preset.label"
        :color="isActive(preset.value) ? 'primary' : 'neutral'"
        :variant="isActive(preset.value) ? 'subtle' : 'ghost'"
        :aria-pressed="isActive(preset.value)"
        class="shrink-0 max-sm:px-2"
        @click="choose(preset.value)"
      />
    </div>
    <form v-if="customOpen" class="flex flex-wrap items-end gap-3" @submit.prevent="applyCustom">
      <UFormField label="From">
        <UInput v-model="dates.from" type="date" required class="w-40 dark:[color-scheme:dark]" />
      </UFormField>
      <UFormField label="To">
        <UInput v-model="dates.to" type="date" required class="w-40 dark:[color-scheme:dark]" />
      </UFormField>
      <UButton type="submit" color="neutral" variant="subtle" label="Apply" />
      <p v-if="problem" role="alert" class="w-full text-sm text-error">{{ problem }}</p>
    </form>
  </div>
</template>
