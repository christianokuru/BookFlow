<script setup lang="ts">
withDefaults(defineProps<{ rows?: number }>(), { rows: 6 })
</script>

<template>
  <div class="divide-y divide-default" role="status" aria-label="Loading">
    <div v-for="row in rows" :key="row" class="flex items-center gap-4 px-4 py-4 sm:px-5">
      <USkeleton class="size-10 shrink-0 rounded-full" />
      <div class="flex-1 space-y-2">
        <USkeleton class="h-4 w-1/3" />
        <USkeleton class="h-3 w-1/2" />
      </div>
      <USkeleton class="h-5 w-16" />
    </div>
  </div>
</template>
