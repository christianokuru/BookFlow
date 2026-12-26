<script setup lang="ts">
/** Coloured frame with neutral text: the theme's coloured text is too faint on light backgrounds. */
withDefaults(defineProps<{ title: string, description?: string, color?: 'warning' | 'error' | 'success', icon?: string }>(), {
  description: undefined, color: 'error', icon: 'i-lucide-circle-alert'
})
</script>

<template>
  <UAlert :color="color" variant="subtle" :icon="icon" :title="title" :description="description" :ui="{ title: 'text-highlighted', description: 'text-toned opacity-100' }" />
</template>
