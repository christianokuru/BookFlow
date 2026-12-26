<script setup lang="ts">
/** A large tappable choice that moves the booking flow forward. */
defineProps<{ selected: boolean }>()
</script>

<template>
  <button
    type="button"
    class="glass flex w-full cursor-pointer items-center gap-4 p-3 text-start transition-colors hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-4"
    :class="{ 'glow-primary': selected }"
    :aria-pressed="selected"
  >
    <slot />
    <UIcon :name="selected ? 'i-lucide-circle-check' : 'i-lucide-chevron-right'" class="ms-auto size-5 shrink-0" :class="selected ? 'text-primary' : 'text-dimmed'" />
  </button>
</template>
