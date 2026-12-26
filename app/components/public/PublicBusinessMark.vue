<script setup lang="ts">
const props = withDefaults(defineProps<{ name: string, logoUrl: string | null, size?: number }>(), { size: 40 })

const initials = computed(() => props.name.split(/\s+/).slice(0, 2).map(word => word[0]?.toUpperCase()).join(''))
</script>

<template>
  <img
    v-if="logoUrl"
    :src="logoUrl"
    :width="size"
    :height="size"
    alt=""
    class="shrink-0 rounded-xl border border-default bg-elevated object-cover"
    :style="{ width: `${size}px`, height: `${size}px` }"
  >
  <span
    v-else
    aria-hidden="true"
    class="grid shrink-0 place-items-center rounded-xl bg-primary font-semibold text-inverted"
    :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${size * 0.38}px` }"
  >{{ initials }}</span>
</template>
