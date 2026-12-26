<script setup lang="ts">
const props = defineProps<{ label: string, used: number, limit: number | null }>()

const color = computed(() => {
  if (props.limit === null || props.used < props.limit * 0.8) return 'primary'
  return props.used >= props.limit ? 'error' : 'warning'
})
const summary = computed(() => props.limit === null ? `${props.used} used, no limit` : `${props.used} of ${props.limit}`)
</script>

<template>
  <div>
    <div class="flex items-baseline justify-between gap-3 text-sm">
      <span class="text-toned">{{ label }}</span>
      <span class="tabular-nums text-muted">{{ summary }}</span>
    </div>
    <UProgress v-if="limit !== null" class="mt-2" :model-value="Math.min(used, limit)" :max="limit" :color="color" :get-value-label="() => label" :get-value-text="() => summary" />
    <p v-if="limit !== null && used >= limit" class="mt-1.5 text-xs text-warning">{{ used > limit ? 'Over the limit of this plan.' : 'You have reached this limit.' }}</p>
  </div>
</template>
