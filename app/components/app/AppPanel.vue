<script setup lang="ts">
defineProps<{ title?: string, description?: string, accent?: 'primary' | 'secondary' }>()
const id = useId()
</script>

<template>
  <section
    class="glass min-w-0 p-5"
    :class="{ 'glow-primary': accent === 'primary', 'glow-secondary': accent === 'secondary' }"
    :aria-labelledby="title ? id : undefined"
  >
    <div v-if="title || $slots.actions" class="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h2 v-if="title" :id="id" class="text-base font-semibold text-highlighted">{{ title }}</h2>
        <p v-if="description" class="mt-0.5 text-sm text-muted">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
        <slot name="actions" />
      </div>
    </div>
    <slot />
  </section>
</template>
