<script setup lang="ts">
defineProps<{ to: string, label: string }>()
</script>

<template>
  <UButton :to="to" :label="label" icon="i-lucide-arrow-left" color="neutral" variant="link" class="mb-3 ps-0" />
</template>
