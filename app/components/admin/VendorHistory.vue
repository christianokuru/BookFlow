<script setup lang="ts">
import type { VendorDetailDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ vendor: VendorDetailDto }>()
const emit = defineEmits<{ updated: [vendor: VendorDetailDto] }>()
const note = ref('')
const { pending, error, run } = useAction()
const save = () => run(async () => {
  emit('updated', await $fetch<VendorDetailDto>(`/api/admin/businesses/${props.vendor.id}/notes`, { method: 'POST', body: { body: note.value } }))
  note.value = ''
})
</script>

<template>
  <AppPanel title="Notes and history" description="Only you can see this.">
    <form class="space-y-3" @submit.prevent="save">
      <SettingsActionError :error="error" />
      <UTextarea v-model="note" :rows="2" :maxlength="1000" class="w-full" aria-label="New note" placeholder="Called them, will upgrade on Friday" />
      <UButton type="submit" label="Add note" color="neutral" variant="subtle" :loading="pending" :disabled="!note.trim()" />
    </form>
    <ul v-if="vendor.history.length" class="mt-5 space-y-4 border-t border-default pt-5">
      <li v-for="entry in vendor.history" :key="entry.id" class="flex gap-3 text-sm">
        <UIcon :name="ACTION_META[entry.action].icon" class="mt-0.5 size-4 shrink-0 text-primary" />
        <div class="min-w-0">
          <p class="font-medium text-highlighted">{{ ACTION_META[entry.action].label }}</p>
          <p v-if="entry.note" class="break-words whitespace-pre-line text-toned">{{ entry.note }}</p>
          <p class="text-xs text-muted">{{ adminDay(entry.createdAt) }}<template v-if="entry.by"> · {{ entry.by }}</template></p>
        </div>
      </li>
    </ul>
  </AppPanel>
</template>
