<script setup lang="ts">
defineProps<{ items: { question: string, answer: string }[] }>()
</script>

<template>
  <div class="divide-y divide-default border-y border-default">
    <!-- Native disclosure: works before any script has loaded and is found by in-page search. -->
    <details v-for="item in items" :key="item.question" class="group">
      <summary class="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-highlighted focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        {{ item.question }}
        <UIcon name="i-lucide-chevron-down" class="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <p class="max-w-prose pb-5 text-muted">{{ item.answer }}</p>
    </details>
  </div>
</template>
