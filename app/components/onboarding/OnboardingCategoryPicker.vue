<script setup lang="ts">
import type { BusinessCategory } from '#shared/utils/constants'

const model = defineModel<BusinessCategory | undefined>()
const ICONS: Record<BusinessCategory, string> = {
  makeup_artist: 'i-lucide-brush',
  photographer: 'i-lucide-camera',
  barber: 'i-lucide-scissors',
  hairstylist: 'i-lucide-sparkles',
  event_decorator: 'i-lucide-flower-2',
  cleaning: 'i-lucide-spray-can',
  tutor: 'i-lucide-graduation-cap',
  personal_trainer: 'i-lucide-dumbbell',
  beauty: 'i-lucide-gem',
  other: 'i-lucide-briefcase-business'
}
</script>

<template>
  <!-- Native radios keep arrow-key navigation and screen-reader grouping. -->
  <div role="radiogroup" aria-label="Category" class="grid grid-cols-2 gap-2 sm:grid-cols-3">
    <label
      v-for="category in BUSINESS_CATEGORIES"
      :key="category"
      class="flex min-h-12 cursor-pointer items-center gap-2.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary sm:last:col-span-3"
      :class="model === category ? 'border-primary bg-primary/10 text-highlighted' : 'border-default bg-elevated/40 text-toned hover:border-accented'"
    >
      <input v-model="model" type="radio" name="category" :value="category" class="sr-only">
      <UIcon :name="ICONS[category]" class="size-4.5 shrink-0" :class="model === category ? 'text-primary' : 'text-dimmed'" />
      {{ BUSINESS_CATEGORY_LABELS[category] }}
    </label>
  </div>
</template>
