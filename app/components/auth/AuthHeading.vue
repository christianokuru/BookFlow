<script setup lang="ts">
defineProps<{ title: string, description?: string, icon?: string, color?: 'primary' | 'success' | 'error' }>()
</script>

<template>
  <div class="mb-6">
    <span
      v-if="icon"
      class="mb-5 grid size-12 place-items-center rounded-md border"
      :class="{
        'border-success/30 bg-success/10 text-success': color === 'success',
        'border-error/30 bg-error/10 text-error': color === 'error',
        'border-primary/30 bg-primary/10 text-primary': !color || color === 'primary'
      }"
    >
      <UIcon :name="icon" class="size-6" />
    </span>
    <h1 class="text-2xl font-semibold tracking-tight text-highlighted">{{ title }}</h1>
    <p v-if="description" class="mt-2 text-sm text-muted">{{ description }}</p>
    <slot />
  </div>
</template>
