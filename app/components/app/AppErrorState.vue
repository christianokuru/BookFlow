<script setup lang="ts">
withDefaults(defineProps<{ message?: string }>(), { message: 'We could not load this. Check your connection and try again.' })
defineEmits<{ retry: [] }>()
</script>

<template>
  <div role="alert" class="flex flex-col items-center px-4 py-10 text-center">
    <span class="mb-4 grid size-12 place-items-center rounded-md border border-error/30 bg-error/10">
      <UIcon name="i-lucide-cloud-off" class="size-6 text-error" />
    </span>
    <p class="max-w-sm text-sm text-toned">{{ message }}</p>
    <UButton class="mt-5" color="neutral" variant="subtle" icon="i-lucide-refresh-cw" label="Try again" @click="$emit('retry')" />
  </div>
</template>
