<script setup lang="ts">
import type { AvailabilityDto, PublicBookingDto, PublicBusinessDto } from '#shared/types/api'

const props = defineProps<{ endpoint: string, booking: PublicBookingDto }>()
const emit = defineEmits<{ close: [], rescheduled: [booking: PublicBookingDto], rejected: [message: string] }>()

/** Used only if the business profile cannot be read; the server enforces the real limit. */
const FALLBACK_ADVANCE_DAYS = 60

const startsAt = ref<string | null>(null)
const maxAdvanceDays = ref<number | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)
/** Changing this remounts the picker, which reloads its slots. */
const pickerKey = ref(0)
const heading = useTemplateRef<HTMLElement>('heading')

const { timezone } = props.booking.business
const whenText = (iso: string) => formatInZone(iso, timezone, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

const loadSlots = (range: { from: string, to: string }) =>
  $fetch<AvailabilityDto>(`${props.endpoint}/availability`, { query: range })

onMounted(async () => {
  heading.value?.focus()
  maxAdvanceDays.value = await $fetch<PublicBusinessDto>(`/api/public/${props.booking.business.slug}`)
    .then(business => business.maxAdvanceDays)
    .catch(() => FALLBACK_ADVANCE_DAYS)
})

async function reschedule() {
  saving.value = true
  error.value = null
  try {
    const updated = await $fetch<PublicBookingDto>(`${props.endpoint}/reschedule`, { method: 'POST', body: { startsAt: startsAt.value } })
    emit('rescheduled', updated)
  } catch (cause) {
    const { code, message } = toApiError(cause)
    if (['CHANGE_WINDOW_PASSED', 'INVALID_TRANSITION', 'FORBIDDEN'].includes(code)) return emit('rejected', message)
    if (code === 'SLOT_UNAVAILABLE') {
      startsAt.value = null
      pickerKey.value++
      error.value = 'That time was just taken. Your booking has not changed; please pick another time.'
    } else {
      error.value = message
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="glass p-4 sm:p-6" aria-labelledby="reschedule-title">
    <h2 id="reschedule-title" ref="heading" tabindex="-1" class="text-lg font-semibold text-highlighted outline-none">Choose a new time</h2>
    <p class="mt-1 mb-5 text-sm text-muted">Your current time, {{ whenText(booking.startsAt) }}, is kept until you confirm a new one.</p>
    <PublicAlert v-if="error" class="mb-5" :title="error" role="alert" />

    <PublicSlotPicker v-if="maxAdvanceDays" :key="pickerKey" v-model="startsAt" :load="loadSlots" :timezone="timezone" :max-advance-days="maxAdvanceDays" />
    <USkeleton v-else class="h-80 rounded-xl" />

    <div class="mt-6 flex flex-col-reverse gap-2 border-t border-default pt-5 sm:flex-row sm:items-center sm:justify-end">
      <p v-if="startsAt" class="text-sm text-toned sm:me-auto" aria-live="polite">New time: <strong class="font-semibold text-highlighted">{{ whenText(startsAt) }}</strong></p>
      <UButton label="Keep current time" color="neutral" variant="ghost" class="min-h-11 justify-center" :disabled="saving" @click="$emit('close')" />
      <UButton label="Move booking" class="min-h-11 justify-center" :disabled="!startsAt" :loading="saving" @click="reschedule" />
    </div>
  </section>
</template>
