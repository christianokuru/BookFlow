<script setup lang="ts">
import type { z } from 'zod'
import type { StaffDto } from '#shared/types/api'
import { staffInput } from '#shared/schemas/business'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ staff: StaffDto | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [staff: StaffDto] }>()

const { api } = useBusiness()
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const state = reactive({ name: '', title: '', isActive: true })

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  Object.assign(state, { name: props.staff?.name ?? '', title: props.staff?.title ?? '', isActive: props.staff?.isActive ?? true })
}, { immediate: true })

async function save(body: z.output<typeof staffInput>) {
  await run(async () => {
    const saved = props.staff
      ? await $fetch<StaffDto>(`${api.value}/staff/${props.staff.id}`, { method: 'PATCH', body })
      : await $fetch<StaffDto>(`${api.value}/staff`, { method: 'POST', body })
    emit('saved', saved)
    open.value = false
  }, { success: props.staff ? 'Calendar updated' : 'Calendar added', form: form.value })
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="staff ? 'Edit calendar' : 'New staff calendar'"
    description="Customers can choose this person when they book."
    :dismissible="!pending"
    :close="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="staff-form" ref="form" :schema="staffInput" :state="state" class="space-y-5" @submit="save($event.data)">
        <SettingsActionError :error="error" />
        <UFormField label="Name" name="name" required>
          <UInput v-model="state.name" autocomplete="off" />
        </UFormField>
        <UFormField label="Title" name="title" hint="Optional">
          <UInput v-model="state.title" placeholder="Senior stylist" autocomplete="off" />
        </UFormField>
        <UFormField name="isActive">
          <USwitch v-model="state.isActive" label="Taking bookings" description="When off, existing bookings stay but no new ones can be made." />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="staff-form" :label="staff ? 'Save changes' : 'Add calendar'" :loading="pending" />
    </template>
  </UModal>
</template>
