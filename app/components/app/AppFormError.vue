<script setup lang="ts">
defineProps<{ message: string }>()
</script>

<template>
  <div role="alert" aria-live="assertive">
    <UAlert v-if="message" color="error" variant="subtle" icon="i-lucide-circle-x" :description="message" />
  </div>
</template>
