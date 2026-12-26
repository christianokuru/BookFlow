<script setup lang="ts">
const props = defineProps<{ slug: string, name: string }>()
const { url, display, whatsappUrl, copy } = usePublicLink(() => props.slug, () => props.name)
</script>

<template>
  <div class="space-y-3">
    <div class="flex items-center gap-2 rounded-md border border-default bg-elevated/50 py-1 ps-3 pe-1">
      <UIcon name="i-lucide-link" class="size-4 shrink-0 text-dimmed" />
      <span class="min-w-0 flex-1 truncate text-sm text-default">{{ display }}</span>
      <UButton icon="i-lucide-copy" color="neutral" variant="ghost" aria-label="Copy booking link" @click="copy" />
    </div>
    <div class="grid grid-cols-2 gap-2">
      <UButton :to="url" target="_blank" icon="i-lucide-external-link" color="neutral" variant="subtle" label="View page" block />
      <UButton :to="whatsappUrl" target="_blank" rel="noopener noreferrer" icon="i-lucide-message-circle" color="success" variant="subtle" label="WhatsApp" block />
    </div>
  </div>
</template>
