<script setup lang="ts">
import type { BusinessCategory } from '#shared/utils/constants'

defineProps<{ name: string, slug: string, category?: BusinessCategory, city?: string }>()
const { host } = useRequestURL()
</script>

<template>
  <figure class="overflow-hidden rounded-md border border-default bg-default/60">
    <figcaption class="flex items-center gap-2 border-b border-default bg-elevated/60 px-3 py-2 text-xs text-muted">
      <UIcon name="i-lucide-lock" class="size-3.5 shrink-0" />
      <span class="truncate">{{ host }}/{{ slug || 'your-business' }}</span>
    </figcaption>
    <div class="flex items-center gap-3 p-4">
      <UAvatar :alt="name" size="xl" class="rounded-md" />
      <div class="min-w-0">
        <p class="truncate font-semibold text-highlighted">{{ name }}</p>
        <p class="truncate text-sm text-muted">{{ [category && BUSINESS_CATEGORY_LABELS[category], city].filter(Boolean).join(', ') }}</p>
      </div>
      <span class="ms-auto rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-inverted" aria-hidden="true">Book</span>
    </div>
  </figure>
</template>
