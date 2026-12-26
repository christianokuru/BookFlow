<script setup lang="ts">
const props = withDefaults(defineProps<{
  label: string
  value: string | number
  icon?: string
  hint?: string
  /** Fractional change against the previous period: 0.12 is +12%. */
  trend?: number | null
  accent?: 'primary' | 'secondary' | 'none'
  loading?: boolean
}>(), { icon: undefined, hint: undefined, trend: undefined, accent: 'none' })

const change = computed(() => {
  if (props.trend == null || !Number.isFinite(props.trend)) return null
  const percent = Math.round(props.trend * 100)
  if (percent === 0) return { label: 'No change', icon: 'i-lucide-minus', class: 'text-muted' }
  return percent > 0
    ? { label: `+${percent}%`, icon: 'i-lucide-trending-up', class: 'text-success' }
    : { label: `${percent}%`, icon: 'i-lucide-trending-down', class: 'text-error' }
})
</script>

<template>
  <div class="glass min-w-0 p-4" :class="{ 'glow-primary': accent === 'primary', 'glow-secondary': accent === 'secondary' }">
    <div class="flex items-center justify-between gap-2">
      <p class="truncate text-sm text-muted">{{ label }}</p>
      <UIcon v-if="icon" :name="icon" class="size-4 shrink-0 text-dimmed" />
    </div>
    <template v-if="loading">
      <USkeleton class="mt-2 h-8 w-24" />
      <USkeleton class="mt-2 h-4 w-32" />
    </template>
    <template v-else>
      <p class="mt-1 truncate text-xl font-semibold tracking-tight text-highlighted sm:text-2xl">{{ value }}</p>
      <p v-if="change || hint" class="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted">
        <span v-if="change" class="inline-flex items-center gap-1 font-medium" :class="change.class">
          <UIcon :name="change.icon" class="size-3.5" />{{ change.label }}
        </span>
        <span v-if="hint">{{ hint }}</span>
      </p>
    </template>
  </div>
</template>
