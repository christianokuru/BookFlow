<script setup lang="ts">
import type { BookingDetailDto } from '#shared/types/api'
import type { BookingStatus } from '#shared/utils/constants'

/** Status buttons for the transitions the server allows, each behind a confirmation. */
const props = defineProps<{ booking: BookingDetailDto }>()
const emit = defineEmits<{ updated: [booking: BookingDetailDto], stale: [] }>()

const { api } = useBusiness()
const toast = useToast()

interface Action { label: string, icon: string, color: 'primary' | 'success' | 'error' | 'neutral', variant: 'solid' | 'subtle', title: string, description: string, reason?: string }
const ACTIONS: Record<BookingStatus, Action | null> = {
  pending: null,
  confirmed: { label: 'Confirm booking', icon: 'i-lucide-check', color: 'primary', variant: 'solid', title: 'Confirm this booking?', description: 'The customer gets a confirmation email if you have their address.' },
  completed: { label: 'Mark completed', icon: 'i-lucide-circle-check', color: 'success', variant: 'subtle', title: 'Mark as completed?', description: 'Use this once the appointment has taken place.' },
  no_show: { label: 'Mark no-show', icon: 'i-lucide-user-x', color: 'neutral', variant: 'subtle', title: 'Mark as a no-show?', description: 'This is counted in the customer’s history.', reason: 'Note' },
  cancelled: { label: 'Cancel booking', icon: 'i-lucide-ban', color: 'error', variant: 'subtle', title: 'Cancel this booking?', description: 'The time becomes free again. This cannot be undone.', reason: 'Reason' }
}
const actions = computed(() => props.booking.allowedTransitions.flatMap(status => ACTIONS[status] ? [{ status, ...ACTIONS[status] }] : []))

const pending = ref<(typeof actions.value)[number] | null>(null)
const open = ref(false)
const reason = ref('')
const saving = ref(false)

function ask(action: (typeof actions.value)[number]) {
  pending.value = action
  reason.value = ''
  open.value = true
}

async function apply() {
  if (!pending.value) return
  saving.value = true
  try {
    const updated = await $fetch<BookingDetailDto>(`${api.value}/bookings/${props.booking.id}/status`, {
      method: 'POST',
      body: { status: pending.value.status, reason: reason.value }
    })
    emit('updated', updated)
    toast.add({ title: `Booking ${BOOKING_STATUS_META[updated.status].label.toLowerCase()}`, icon: 'i-lucide-check', color: 'success' })
    open.value = false
  } catch (error) {
    const { code, message } = toApiError(error)
    toast.add({ title: message, color: 'error', icon: 'i-lucide-circle-x' })
    if (code === 'INVALID_TRANSITION') {
      // Someone else changed it first: show the current state.
      open.value = false
      emit('stale')
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton v-for="action in actions" :key="action.status" :label="action.label" :icon="action.icon" :color="action.color" :variant="action.variant" @click="ask(action)" />
    <slot />
    <AppConfirmModal
      v-if="pending"
      v-model:open="open"
      :title="pending.title"
      :description="pending.description"
      :confirm-label="pending.label"
      :dismiss-label="pending.status === 'cancelled' ? 'Keep booking' : 'Cancel'"
      :color="pending.color"
      :loading="saving"
      @confirm="apply"
    >
      <UFormField v-if="pending.reason" :label="pending.reason" hint="Optional">
        <UTextarea v-model="reason" :rows="3" :maxlength="300" autofocus />
      </UFormField>
    </AppConfirmModal>
  </div>
</template>
