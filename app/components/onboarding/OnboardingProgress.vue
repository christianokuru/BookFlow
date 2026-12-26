<script setup lang="ts">
defineProps<{ step: number, titles: string[] }>()
</script>

<template>
  <div>
    <p class="text-sm text-muted">Step {{ step }} of {{ titles.length }}<span class="sr-only">: {{ titles[step - 1] }}</span></p>
    <div class="mt-3 grid auto-cols-fr grid-flow-col gap-2" aria-hidden="true">
      <span v-for="(title, i) in titles" :key="title" class="h-1 rounded-full transition-colors duration-300" :class="i < step ? 'bg-primary' : 'bg-accented'" />
    </div>
  </div>
</template>
