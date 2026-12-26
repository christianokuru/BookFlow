<script setup lang="ts">
import type { CustomerNoteDto } from '#shared/types/api'
import { customerNoteInput } from '#shared/schemas/customer'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ customerId: string }>()
const notes = defineModel<CustomerNoteDto[]>('notes', { required: true })

const { api, business, can } = useBusiness()
const state = reactive({ body: '' })
const form = useTemplateRef('form')
const { pending, error, run } = useAction()

async function add(body: { body: string }) {
  await run(async () => {
    const note = await $fetch<CustomerNoteDto>(`${api.value}/customers/${props.customerId}/notes`, { method: 'POST', body })
    notes.value = [note, ...notes.value]
    state.body = ''
  }, { form: form.value })
}

const removing = ref<CustomerNoteDto | null>(null)
const removeOpen = computed({ get: () => !!removing.value, set: (isOpen) => { if (!isOpen) removing.value = null } })
const { pending: removePending, run: runRemove } = useAction({ toast: true })
async function remove() {
  const target = removing.value
  if (!target) return
  const done = await runRemove(() => $fetch<unknown>(`${api.value}/customers/${props.customerId}/notes/${target.id}`, { method: 'DELETE' }), { success: 'Note deleted' })
  if (!done) return
  notes.value = notes.value.filter(n => n.id !== target.id)
  removing.value = null
}
</script>

<template>
  <AppPanel title="Internal notes" description="Only your team can see these.">
    <UForm v-if="can('customers:write')" ref="form" :schema="customerNoteInput" :state="state" :validate-on="[]" class="mb-5 space-y-3" @submit="add($event.data)">
      <SettingsActionError :error="error" />
      <UFormField name="body">
        <UTextarea v-model="state.body" :rows="2" autoresize :maxrows="8" aria-label="New note" placeholder="Skin sensitivities, preferences, parking…" />
      </UFormField>
      <div class="flex justify-end">
        <UButton type="submit" color="neutral" variant="subtle" label="Add note" :loading="pending" :disabled="!state.body.trim()" />
      </div>
    </UForm>

    <p v-if="!notes.length" class="text-sm text-muted">No notes yet.</p>
    <ul v-else class="space-y-3">
      <li v-for="note in notes" :key="note.id" class="rounded-lg border border-default bg-elevated/40 p-3">
        <p class="whitespace-pre-line break-words text-sm text-default">{{ note.body }}</p>
        <div class="mt-2 flex items-center justify-between gap-2 text-xs text-muted">
          <span>{{ note.authorName ?? 'Former member' }} · {{ formatInZone(note.createdAt, business!.timezone, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }}</span>
          <UButton v-if="note.canDelete" icon="i-lucide-trash-2" size="sm" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" aria-label="Delete note" @click="() => { removing = note }" />
        </div>
      </li>
    </ul>

    <AppConfirmModal v-model:open="removeOpen" title="Delete this note?" description="This cannot be undone." confirm-label="Delete note" color="error" :loading="removePending" @confirm="remove" />
  </AppPanel>
</template>
