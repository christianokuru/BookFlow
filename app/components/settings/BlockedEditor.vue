<script setup lang="ts">
import type { BlockedPeriodDto, StaffDto } from '#shared/types/api'
import { blockedPeriodInput } from '#shared/schemas/business'
import { useAction } from '~/composables/useAction'
import { todayIn, zonedToInstant } from '~/utils/zoned'

const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [period: BlockedPeriodDto] }>()

const EVERYONE = 'everyone'
const { api, business } = useBusiness()
const timezone = computed(() => business.value!.timezone)
const { data: staff } = useFetch<StaffDto[]>(() => `${api.value}/staff`)
const staffItems = computed(() => [{ value: EVERYONE, label: 'Everyone' }, ...(staff.value ?? []).map(s => ({ value: s.id, label: s.name }))])

const { pending, error, run, clearError } = useAction()
const problem = ref<string | null>(null)
const state = reactive({ staffId: EVERYONE, fromDate: '', fromTime: '', toDate: '', toTime: '', reason: '' })

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  problem.value = null
  const today = todayIn(timezone.value)
  Object.assign(state, { staffId: EVERYONE, fromDate: today, fromTime: '09:00', toDate: today, toTime: '17:00', reason: '' })
})
// Most blocks are within one day, so the end date follows the start until it is later on purpose.
watch(() => state.fromDate, (from, before) => {
  if (state.toDate === before || state.toDate < from) state.toDate = from
})

async function save() {
  const input = blockedPeriodInput.safeParse({
    staffId: state.staffId === EVERYONE ? null : state.staffId,
    startsAt: zonedToInstant(state.fromDate, state.fromTime, timezone.value),
    endsAt: zonedToInstant(state.toDate, state.toTime, timezone.value),
    reason: state.reason
  })
  problem.value = input.success ? null : input.error.issues[0]!.message
  if (!input.success) return
  await run(async () => {
    emit('saved', await $fetch<BlockedPeriodDto>(`${api.value}/blocked-periods`, { method: 'POST', body: input.data }))
    open.value = false
  }, { success: 'Time blocked' })
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Block time"
    description="Nobody can book during this period. Existing bookings are not cancelled."
    :dismissible="!pending"
    :close="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <form id="blocked-form" class="space-y-5" @submit.prevent="save">
        <SettingsActionError :error="error" />
        <UFormField label="Who is unavailable">
          <USelect v-model="state.staffId" :items="staffItems" />
        </UFormField>
        <div class="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-3">
          <UFormField label="From"><UInput v-model="state.fromDate" type="date" required class="dark:[color-scheme:dark]" /></UFormField>
          <UFormField label="Start time"><UInput v-model="state.fromTime" type="time" required class="dark:[color-scheme:dark]" /></UFormField>
          <UFormField label="To"><UInput v-model="state.toDate" type="date" :min="state.fromDate" required class="dark:[color-scheme:dark]" /></UFormField>
          <UFormField label="End time"><UInput v-model="state.toTime" type="time" required class="dark:[color-scheme:dark]" /></UFormField>
        </div>
        <p v-if="problem" role="alert" class="text-sm text-error">{{ problem }}</p>
        <UFormField label="Reason" hint="Optional, only your team sees it">
          <UInput v-model="state.reason" maxlength="200" placeholder="Training day" autocomplete="off" />
        </UFormField>
      </form>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="blocked-form" label="Block time" :loading="pending" />
    </template>
  </UModal>
</template>
