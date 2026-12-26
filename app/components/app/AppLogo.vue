<script setup lang="ts">
withDefaults(defineProps<{ size?: number, showText?: boolean }>(), { size: 32, showText: true })
// Gradient ids must be unique per instance: a hidden logo would otherwise blank the visible one.
const id = useId()
</script>

<template>
  <span class="inline-flex items-center gap-2.5" :role="showText ? undefined : 'img'" :aria-label="showText ? undefined : 'BookFlow'">
    <svg :width="size" :height="size" viewBox="0 0 512 512" aria-hidden="true" class="shrink-0">
      <defs>
        <linearGradient :id="`${id}-a`" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#c084fc" /><stop offset="1" stop-color="#7c3aed" />
        </linearGradient>
        <linearGradient :id="`${id}-b`" x1="0" y1="0" x2="1" y2="1">
          <stop stop-color="#67e8f9" /><stop offset="1" stop-color="#0891b2" />
        </linearGradient>
      </defs>
      <path d="M110 76h140a92 92 0 0 1 0 184H110z" :fill="`url(#${id}-a)`" />
      <path d="M110 226h172a105 105 0 0 1 0 210H110z" :fill="`url(#${id}-b)`" fill-opacity=".9" />
      <circle cx="194" cy="168" r="25" class="fill-white dark:fill-ink-950" />
      <circle cx="194" cy="331" r="25" class="fill-white dark:fill-ink-950" />
    </svg>
    <span v-if="showText" class="text-lg font-semibold tracking-tight text-highlighted">BookFlow</span>
  </span>
</template>
