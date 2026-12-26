<script setup lang="ts">
import type { AvailabilityDto, BookingDetailDto, SlotDto } from '#shared/types/api'

const props = defineProps<{ booking: BookingDetailDto }>()
const emit = defineEmits<{ rescheduled: [booking: BookingDetailDto] }>()
const open = defineModel<boolean>('open', { default: false })

const { api, business } = useBusiness()
const staffId = ref<string | null>(null)
const slot = ref<SlotDto | null>(null)
const saving = ref(false)
const errorMessage = ref('')
const picker = useTemplateRef<{ refresh: () => Promise<void> }>('picker')
const timezone = computed(() => business.value!.timezone)
const maxDate = computed(() => addDays(todayInZone(timezone.value), 365))

watch(open, (isOpen) => {
  if (!isOpen) return
  staffId.value = props.booking.staff.id
  slot.value = null
  errorMessage.value = ''
}, { immediate: true })

/** With `bookingId` the server treats this booking's own time as free and uses its saved duration. */
const load = (range: { from: string, to: string }) => $fetch<AvailabilityDto>(`${api.value}/availability`, {
  query: { bookingId: props.booking.id, staffId: staffId.value ?? undefined, ...range }
})

async function save() {
  if (!slot.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    const updated = await $fetch<BookingDetailDto>(`${api.value}/bookings/${props.booking.id}/reschedule`, {
      method: 'POST',
      body: { startsAt: slot.value.startsAt, staffId: staffId.value }
    })
    open.value = false
    emit('rescheduled', updated)
  } catch (error) {
    const { code, message } = toApiError(error)
    errorMessage.value = message
    if (code === 'SLOT_UNAVAILABLE') {
      slot.value = null
      await picker.value?.refresh()
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Reschedule"
    :description="`Now ${formatDay(booking.startsAt, timezone)} at ${formatTime(booking.startsAt, timezone)}. The customer is told about the change if you have their email.`"
    :dismissible="!saving"
    :ui="{ content: 'max-w-2xl', footer: 'justify-end' }"
  >
    <template #body>
      <UFormField label="With" class="mb-6 sm:max-w-xs">
        <BookingStaffSelect v-model="staffId" />
      </UFormField>
      <BookingSlotPicker
        ref="picker"
        v-model="slot"
        :load="load"
        :timezone="timezone"
        :max-date="maxDate"
        :initial-date="dateInZone(booking.startsAt, timezone)"
        :reset-key="staffId ?? ''"
      />
      <AppFormError :message="errorMessage" class="mt-4" />
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="saving" @click="() => { open = false }" />
      <UButton :label="slot ? `Move to ${formatDay(slot.startsAt, timezone)}, ${formatTime(slot.startsAt, timezone)}` : 'Choose a new time'" :disabled="!slot" :loading="saving" @click="save" />
    </template>
  </UModal>
</template>
