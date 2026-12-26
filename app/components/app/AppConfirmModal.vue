<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  description?: string
  confirmLabel: string
  dismissLabel?: string
  color?: 'primary' | 'success' | 'warning' | 'error' | 'neutral'
  loading?: boolean
}>(), { description: undefined, dismissLabel: 'Cancel', color: 'primary' })
const open = defineModel<boolean>('open', { default: false })
defineEmits<{ confirm: [] }>()
</script>

<template>
  <!-- A request in flight cannot be dismissed, so its outcome is always seen. -->
  <UModal v-model:open="open" :title="title" :description="description" :dismissible="!loading" :close="!loading" :ui="{ footer: 'justify-end' }">
    <template v-if="$slots.default" #body>
      <slot />
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" :label="dismissLabel" :disabled="loading" @click="() => { open = false }" />
      <UButton :color="color" :label="confirmLabel" :loading="loading" @click="$emit('confirm')" />
    </template>
  </UModal>
</template>
