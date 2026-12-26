<script setup lang="ts">
import type { Form } from '@nuxt/ui'
import type { AvailabilityDto, BookingDetailDto, ServiceDto, SlotDto } from '#shared/types/api'
import { dashboardBookingInput } from '#shared/schemas/booking'

const emit = defineEmits<{ created: [booking: BookingDetailDto] }>()
const saving = defineModel<boolean>('saving', { default: false })

const { api, business, can } = useBusiness()
const { prefill } = useNewBooking()
const toast = useToast()

const { data: services, status: servicesStatus, error: servicesError, refresh: refreshServices } = useFetch<ServiceDto[]>(() => `${api.value}/services`)
const active = computed(() => (services.value ?? []).filter(s => s.isActive))
const serviceItems = computed(() => active.value.map(s => ({
  id: s.id,
  label: s.name,
  hint: `${formatDuration(s.durationMinutes)}, ${formatMoney(s.priceMinor, business.value?.currency)}`
})))

const state = reactive({
  serviceId: undefined as string | undefined,
  staffId: null as string | null,
  slot: null as SlotDto | null,
  mode: 'existing' as 'existing' | 'new',
  customer: prefill.value.customer ?? null,
  details: { name: '', phone: '', email: '' },
  note: ''
})
const formError = ref<{ code: string, message: string } | null>(null)
const picker = useTemplateRef<{ refresh: () => Promise<void> }>('picker')
const maxDate = addDays(todayInZone(business.value!.timezone), 365)

const loadAvailability = (range: { from: string, to: string }) => $fetch<AvailabilityDto>(`${api.value}/availability`, {
  query: { serviceId: state.serviceId, staffId: state.staffId ?? undefined, ...range }
})

/** Retrying the same booking reuses its key so it can never be created twice; any edit starts a new attempt. */
let attempt = { fingerprint: '', key: '' }
function buildInput() {
  const fields = {
    serviceId: state.serviceId,
    staffId: state.staffId,
    startsAt: state.slot?.startsAt,
    ...(state.mode === 'existing' ? { customerId: state.customer?.id } : { customer: { ...state.details } }),
    note: state.note
  }
  const fingerprint = JSON.stringify(fields)
  if (fingerprint !== attempt.fingerprint) attempt = { fingerprint, key: crypto.randomUUID() }
  return { ...fields, idempotencyKey: attempt.key }
}

const MISSING: Record<string, string> = { serviceId: 'Choose a service.', startsAt: 'Choose a time.' }
function validate() {
  const result = dashboardBookingInput.safeParse(buildInput())
  const errors = (result.error?.issues ?? []).map((issue) => {
    const name = issue.path.join('.')
    return { name, message: MISSING[name] ?? issue.message }
  })
  // Zod only checks "customer or customerId" once every field is valid; show all problems at once.
  if (state.mode === 'existing' && !state.customer) {
    return [...errors.filter(e => e.name !== 'customer'), { name: 'customer', message: 'Choose a customer.' }]
  }
  return errors
}

// The time grid and customer picker are not native inputs, so errors are refreshed from the state.
const form = useTemplateRef<Form<never>>('form')
const attempted = ref(false)
watch(state, () => { if (attempted.value) form.value?.setErrors(validate()) })

async function submit() {
  saving.value = true
  formError.value = null
  try {
    const booking = await $fetch<BookingDetailDto>(`${api.value}/bookings`, { method: 'POST', body: buildInput() })
    toast.add({ title: 'Booking created', description: `${booking.customer.name}, ${formatDay(booking.startsAt, business.value!.timezone)} at ${formatTime(booking.startsAt, business.value!.timezone)}`, icon: 'i-lucide-check', color: 'success' })
    emit('created', booking)
  } catch (error) {
    formError.value = toApiError(error)
    if (formError.value.code === 'SLOT_UNAVAILABLE') {
      state.slot = null
      await picker.value?.refresh()
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppErrorState v-if="servicesError" @retry="refreshServices()" />
  <AppEmptyState
    v-else-if="servicesStatus === 'success' && !active.length"
    icon="i-lucide-tag"
    title="Add a service first"
    description="Bookings need a service with a price and duration."
  >
    <UButton v-if="can('services:write')" to="/dashboard/services" label="Go to services" />
  </AppEmptyState>
  <UForm v-else id="new-booking" ref="form" method="post" :state="state" :validate="validate" :validate-on="[]" class="space-y-6" @submit="submit" @error="attempted = true">
    <div class="grid gap-4 sm:grid-cols-2">
      <UFormField label="Service" name="serviceId">
        <!-- Nuxt UI labels this button "Show popup"; an explicit name replaces that. -->
        <USelectMenu v-model="state.serviceId" :aria-label="`Service: ${serviceItems.find(s => s.id === state.serviceId)?.label ?? 'not chosen'}`" :items="serviceItems" value-key="id" :search-input="active.length > 7" :loading="servicesStatus === 'pending'" icon="i-lucide-tag" placeholder="Choose a service">
          <template #item-label="{ item }">
            {{ item.label }} <span class="text-muted">{{ item.hint }}</span>
          </template>
        </USelectMenu>
      </UFormField>
      <UFormField label="With">
        <BookingStaffSelect v-model="state.staffId" />
      </UFormField>
    </div>

    <UFormField label="Date and time" name="startsAt">
      <BookingSlotPicker
        v-if="state.serviceId"
        ref="picker"
        v-model="state.slot"
        class="pt-2"
        :load="loadAvailability"
        :timezone="business!.timezone"
        :max-date="maxDate"
        :initial-date="prefill.date"
        :reset-key="`${state.serviceId}:${state.staffId}`"
      />
      <p v-else class="rounded-md border border-dashed border-accented px-4 py-6 text-center text-sm text-muted">Choose a service to see free times.</p>
    </UFormField>

    <fieldset class="space-y-4">
      <legend class="mb-2 text-sm font-medium text-default">Customer</legend>
      <AppSegmented
        v-model="state.mode"
        :items="[{ label: 'Existing', value: 'existing' }, { label: 'New', value: 'new' }]"
      />
      <UFormField v-if="state.mode === 'existing'" name="customer" :ui="{ container: 'mt-0' }">
        <BookingCustomerSelect v-model="state.customer" />
      </UFormField>
      <div v-else class="grid gap-4 sm:grid-cols-2">
        <UFormField label="Name" name="customer.name" class="sm:col-span-2">
          <UInput v-model="state.details.name" autocomplete="off" />
        </UFormField>
        <UFormField label="Phone" name="customer.phone">
          <UInput v-model="state.details.phone" type="tel" autocomplete="off" />
        </UFormField>
        <UFormField label="Email" name="customer.email" help="For confirmation and reminders.">
          <UInput v-model="state.details.email" type="email" autocomplete="off" />
        </UFormField>
      </div>
    </fieldset>

    <UFormField label="Note" name="note" hint="Optional">
      <UTextarea v-model="state.note" :rows="2" autoresize :maxlength="500" />
    </UFormField>

    <UAlert v-if="formError" role="alert" color="error" variant="subtle" icon="i-lucide-circle-x" :description="formError.message">
      <template v-if="formError.code === 'PLAN_LIMIT_REACHED' && can('billing:read')" #actions>
        <UButton to="/dashboard/billing" label="See plans" color="neutral" variant="subtle" size="sm" />
      </template>
    </UAlert>
  </UForm>
</template>
