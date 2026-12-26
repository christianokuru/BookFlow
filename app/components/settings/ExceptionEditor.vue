<script setup lang="ts">
import type { ExceptionDto } from '#shared/types/api'
import { exceptionInput } from '#shared/schemas/business'
import { useAction } from '~/composables/useAction'
import { todayIn } from '~/utils/zoned'

const props = defineProps<{ exception: ExceptionDto | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [exception: ExceptionDto] }>()

const { api, business } = useBusiness()
const today = computed(() => todayIn(business.value!.timezone))
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()

const KINDS = [
  { value: 'closed' as const, label: 'Closed all day' },
  { value: 'custom_hours' as const, label: 'Different hours' }
]
const state = reactive({ kind: 'closed' as ExceptionDto['kind'], date: '', opensAt: 0, closesAt: 0, reason: '' })

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  const { exception } = props
  Object.assign(state, {
    kind: exception?.kind ?? 'closed', date: exception?.date ?? '', reason: exception?.reason ?? '',
    opensAt: exception?.opensAt ?? 9 * 60, closesAt: exception?.closesAt ?? 13 * 60
  })
}, { immediate: true })

async function save() {
  await run(async () => {
    const saved = await $fetch<ExceptionDto>(`${api.value}/exceptions`, { method: 'POST', body: exceptionInput.parse(state) })
    emit('saved', saved)
    open.value = false
  }, { success: 'Date saved', form: form.value })
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="exception ? 'Edit date' : 'Add a holiday or special hours'"
    description="Overrides your weekly hours for one date. Existing bookings are not cancelled."
    :dismissible="!pending"
    :close="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="exception-form" ref="form" :schema="exceptionInput" :state="state" class="space-y-5" @submit="save">
        <SettingsActionError :error="error" />
        <UFormField label="Date" name="date" required :help="exception ? undefined : 'Saving a date again replaces it.'">
          <UInput v-model="state.date" type="date" :min="today" :disabled="!!exception" class="dark:[color-scheme:dark]" />
        </UFormField>
        <UFormField label="On this date you are" name="kind">
          <URadioGroup v-model="state.kind" :items="KINDS" />
        </UFormField>
        <UFormField v-if="state.kind === 'custom_hours'" label="Hours" name="closesAt">
          <div class="flex items-center gap-2">
            <SettingsTimeSelect v-model="state.opensAt" label="Opens at" />
            <span class="text-sm text-muted">to</span>
            <SettingsTimeSelect v-model="state.closesAt" label="Closes at" />
          </div>
        </UFormField>
        <UFormField label="Reason" name="reason" hint="Optional, only your team sees it">
          <UInput v-model="state.reason" placeholder="Public holiday" autocomplete="off" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="exception-form" label="Save date" :loading="pending" />
    </template>
  </UModal>
</template>
