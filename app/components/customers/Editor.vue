<script setup lang="ts">
import type { z } from 'zod'
import type { CustomerDetailDto } from '#shared/types/api'
import { customerInput } from '#shared/schemas/customer'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ customer?: CustomerDetailDto | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [customer: CustomerDetailDto] }>()

const { api } = useBusiness()
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const state = reactive({ name: '', email: '', phone: '' })

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  Object.assign(state, { name: props.customer?.name ?? '', email: props.customer?.email ?? '', phone: props.customer?.phone ?? '' })
}, { immediate: true })

async function save(body: z.output<typeof customerInput>) {
  await run(async () => {
    const saved = props.customer
      ? await $fetch<CustomerDetailDto>(`${api.value}/customers/${props.customer.id}`, { method: 'PATCH', body })
      : await $fetch<CustomerDetailDto>(`${api.value}/customers`, { method: 'POST', body })
    open.value = false
    emit('saved', saved)
  }, { success: props.customer ? 'Customer updated' : 'Customer added', form: form.value })
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="customer ? 'Edit customer' : 'New customer'"
    description="Add an email address or a phone number so you can reach them."
    :dismissible="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="customer-form" ref="form" :schema="customerInput" :state="state" class="space-y-5" @submit="save($event.data)">
        <SettingsActionError :error="error" />
        <UFormField label="Name" name="name" required>
          <UInput v-model="state.name" autocomplete="off" />
        </UFormField>
        <UFormField label="Phone" name="phone">
          <UInput v-model="state.phone" type="tel" inputmode="tel" autocomplete="off" placeholder="0803 123 4567" />
        </UFormField>
        <UFormField label="Email" name="email" help="Confirmations and reminders are sent here.">
          <UInput v-model="state.email" type="email" inputmode="email" autocomplete="off" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="customer-form" :label="customer ? 'Save changes' : 'Add customer'" :loading="pending" />
    </template>
  </USlideover>
</template>
