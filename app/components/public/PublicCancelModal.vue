<script setup lang="ts">
import type { PublicBookingDto } from '#shared/types/api'

const props = defineProps<{ endpoint: string, booking: PublicBookingDto }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ cancelled: [booking: PublicBookingDto], rejected: [message: string] }>()

const reason = ref('')
const saving = ref(false)
const error = ref<string | null>(null)

async function cancelBooking() {
  saving.value = true
  error.value = null
  try {
    const updated = await $fetch<PublicBookingDto>(`${props.endpoint}/cancel`, { method: 'POST', body: { reason: reason.value } })
    emit('cancelled', updated)
    open.value = false
  } catch (cause) {
    const { code, message } = toApiError(cause)
    // The booking changed underneath this page; the page itself explains the new state.
    if (['CHANGE_WINDOW_PASSED', 'INVALID_TRANSITION', 'FORBIDDEN'].includes(code)) {
      open.value = false
      emit('rejected', message)
    } else {
      error.value = message
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Cancel this booking?"
    :description="`${booking.serviceName}, ${formatInZone(booking.startsAt, booking.business.timezone, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Your time will be released for someone else.`"
    :dismissible="!saving"
    :close="!saving"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <PublicAlert v-if="error" class="mb-4" :title="error" role="alert" />
      <p v-if="booking.paidMinor" class="mb-4 text-sm text-toned">
        {{ booking.business.name }} has recorded {{ formatMoney(booking.paidMinor, booking.currency) }} from you. Any refund is handled by them directly.
      </p>
      <UFormField label="Reason" hint="Optional">
        <UTextarea v-model="reason" :rows="3" :maxlength="300" :disabled="saving" />
      </UFormField>
    </template>
    <template #footer>
      <UButton label="Keep booking" color="neutral" variant="ghost" class="min-h-11" :disabled="saving" @click="() => { open = false }" />
      <UButton label="Cancel booking" color="error" class="min-h-11" :loading="saving" @click="cancelBooking" />
    </template>
  </UModal>
</template>
