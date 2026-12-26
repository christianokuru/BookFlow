<script setup lang="ts">
import type { z } from 'zod'
import type { InvitationDto } from '#shared/types/api'
import { inviteInput } from '#shared/schemas/business'
import { canManageRole } from '#shared/utils/permissions'
import { useAction } from '~/composables/useAction'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ invited: [invitation: InvitationDto] }>()

const { api, business } = useBusiness()
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const state = reactive<z.input<typeof inviteInput>>({ email: '', role: 'staff' })

const roles = computed(() => [
  { value: 'staff' as const, label: 'Staff', description: 'Manages bookings and customers. Cannot see payments, reports or settings.' },
  { value: 'admin' as const, label: 'Admin', description: 'Runs the business day to day, including payments, services and settings.' }
].filter(role => canManageRole(business.value!.role, role.value)))

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  Object.assign(state, { email: '', role: 'staff' })
})

async function invite(body: z.output<typeof inviteInput>) {
  await run(async () => {
    emit('invited', await $fetch<InvitationDto>(`${api.value}/invitations`, { method: 'POST', body }))
    open.value = false
  }, { success: `Invitation created for ${body.email}`, form: form.value })
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Invite a team member"
    description="They get an email with a link that works for 7 days and signs them in to this dashboard."
    :dismissible="!pending"
    :close="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="invite-form" ref="form" :schema="inviteInput" :state="state" class="space-y-5" @submit="invite($event.data)">
        <SettingsActionError :error="error" />
        <UFormField label="Email" name="email" required>
          <UInput v-model="state.email" type="email" inputmode="email" autocomplete="off" />
        </UFormField>
        <UFormField label="Role" name="role" required>
          <URadioGroup v-model="state.role" :items="roles" variant="card" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="invite-form" label="Send invitation" :loading="pending" />
    </template>
  </UModal>
</template>
