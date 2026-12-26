<script setup lang="ts">
defineProps<{ icon: string, title: string, description?: string }>()
</script>

<template>
  <div class="flex flex-col items-center px-4 py-10 text-center">
    <span class="mb-4 grid size-12 place-items-center rounded-md border border-default bg-elevated/60">
      <UIcon :name="icon" class="size-6 text-muted" />
    </span>
    <p class="font-medium text-highlighted">{{ title }}</p>
    <p v-if="description" class="mt-1 max-w-sm text-sm text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-5 flex flex-wrap justify-center gap-2">
      <slot />
    </div>
  </div>
</template>
