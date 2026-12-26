<script setup lang="ts">
/** A whole-page message: unknown link, bookings closed, connection trouble. */
defineProps<{ icon: string, title: string, description: string }>()
</script>

<template>
  <div class="glass mx-auto my-8 flex max-w-lg flex-col items-center p-8 text-center sm:my-16">
    <span class="mb-5 grid size-14 place-items-center rounded-2xl border border-primary/30 bg-primary/10">
      <UIcon :name="icon" class="size-7 text-primary" />
    </span>
    <h1 class="text-xl font-semibold tracking-tight text-highlighted">{{ title }}</h1>
    <p class="mt-2 text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-6 flex flex-wrap justify-center gap-3">
      <slot />
    </div>
  </div>
</template>
