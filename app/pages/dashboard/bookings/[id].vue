<script setup lang="ts">
import type { BookingDetailDto } from '#shared/types/api'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })

const { api, business, can } = useBusiness()
const toast = useToast()
const route = useRoute()
const timezone = computed(() => business.value!.timezone)

const { data: booking, error, refresh } = useFetch<BookingDetailDto>(() => `${api.value}/bookings/${route.params.id}`, { deep: false })
useHead({ title: () => booking.value ? `Booking ${booking.value.reference}` : 'Booking' })

const notFound = computed(() => error.value?.statusCode === 404)
const canWrite = computed(() => can('bookings:write'))
const rescheduleOpen = ref(false)

const facts = computed(() => {
  const b = booking.value
  if (!b) return []
  return [
    { label: 'Service', value: b.serviceName },
    { label: 'Duration', value: formatDuration(b.durationMinutes) },
    { label: 'With', value: b.staff.name },
    { label: 'Price', value: formatMoney(b.priceMinor, b.currency) },
    { label: 'Booked', value: `${formatDay(b.createdAt, timezone.value)}, ${b.source === 'public' ? 'on your booking page' : 'by your team'}` }
  ]
})
const contacts = computed(() => {
  const { email, phone } = booking.value?.customer ?? {}
  const whatsapp = phone ? whatsappUrl(phone, business.value!.currency) : null
  return [
    ...(phone ? [{ label: 'Call', value: phone, icon: 'i-lucide-phone', to: telUrl(phone) }] : []),
    ...(whatsapp ? [{ label: 'WhatsApp', value: '', icon: 'i-lucide-message-circle', to: whatsapp }] : []),
    ...(email ? [{ label: 'Email', value: email, icon: 'i-lucide-mail', to: `mailto:${email}` }] : [])
  ]
})

function onRescheduled(updated: BookingDetailDto) {
  booking.value = updated
  toast.add({ title: `Moved to ${formatDay(updated.startsAt, timezone.value)} at ${formatTime(updated.startsAt, timezone.value)}`, icon: 'i-lucide-check', color: 'success' })
}
</script>

<template>
  <div>
    <UButton to="/dashboard/bookings" icon="i-lucide-arrow-left" color="neutral" variant="link" label="All bookings" class="mb-3 px-0" />

    <div v-if="notFound" class="glass">
      <AppEmptyState icon="i-lucide-search-x" title="Booking not found" description="It may belong to another business, or the link is wrong." />
    </div>
    <div v-else-if="error" class="glass"><AppErrorState :message="toApiError(error).message" @retry="refresh()" /></div>
    <div v-else-if="!booking" class="space-y-4" aria-label="Loading booking">
      <USkeleton class="h-10 w-72" />
      <div class="grid gap-4 lg:grid-cols-3">
        <USkeleton class="h-72 rounded-lg lg:col-span-2" />
        <USkeleton class="h-72 rounded-lg" />
      </div>
    </div>

    <template v-else>
      <header class="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 class="text-2xl font-semibold tracking-tight text-highlighted">{{ booking.customer.name }}</h1>
        <BookingStatusBadge :status="booking.status" size="lg" />
        <p class="w-full text-sm text-muted">Reference {{ booking.reference }}</p>
      </header>

      <div class="grid items-start gap-4 lg:grid-cols-3">
        <div class="min-w-0 space-y-4 lg:col-span-2">
          <AppPanel title="Appointment" accent="primary">
            <p class="text-xl font-semibold tracking-tight text-highlighted">
              {{ formatInZone(booking.startsAt, timezone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }}
            </p>
            <p class="mt-1 text-toned tabular-nums">{{ formatTime(booking.startsAt, timezone) }}–{{ formatTime(booking.endsAt, timezone) }}</p>

            <dl class="mt-5 grid gap-x-6 gap-y-4 border-t border-default pt-5 text-sm sm:grid-cols-2">
              <div v-for="fact in facts" :key="fact.label" class="min-w-0">
                <dt class="text-muted">{{ fact.label }}</dt>
                <dd class="mt-0.5 font-medium break-words text-highlighted">{{ fact.value }}</dd>
              </div>
              <div v-if="booking.customerNote" class="sm:col-span-2">
                <dt class="text-muted">Note</dt>
                <dd class="mt-0.5 break-words whitespace-pre-line text-default">{{ booking.customerNote }}</dd>
              </div>
              <div v-if="booking.cancellationReason" class="sm:col-span-2">
                <dt class="text-muted">Cancellation reason</dt>
                <dd class="mt-0.5 break-words whitespace-pre-line text-default">{{ booking.cancellationReason }}</dd>
              </div>
            </dl>

            <BookingActions
              v-if="canWrite && (booking.allowedTransitions.length || booking.canReschedule)"
              :booking="booking"
              class="mt-5 border-t border-default pt-5"
              @updated="booking = $event"
              @stale="refresh()"
            >
              <UButton v-if="booking.canReschedule" label="Reschedule" icon="i-lucide-calendar-clock" color="neutral" variant="subtle" @click="() => { rescheduleOpen = true }" />
            </BookingActions>
          </AppPanel>

          <AppPanel title="History">
            <BookingHistory :history="booking.history" :timezone="timezone" :customer-name="booking.customer.name" />
          </AppPanel>
        </div>

        <div class="min-w-0 space-y-4">
          <AppPanel title="Customer">
            <template #actions>
              <UButton :to="`/dashboard/customers/${booking.customer.id}`" label="Profile" color="neutral" variant="ghost" size="sm" trailing-icon="i-lucide-arrow-right" />
            </template>
            <div class="flex items-center gap-3">
              <UAvatar :alt="booking.customer.name" size="lg" />
              <div class="min-w-0 text-sm">
                <p class="truncate font-medium text-highlighted">{{ booking.customer.name }}</p>
                <p v-if="booking.customer.phone" class="truncate text-muted">{{ booking.customer.phone }}</p>
                <p v-if="booking.customer.email" class="truncate text-muted">{{ booking.customer.email }}</p>
              </div>
            </div>
            <div class="mt-4 flex flex-wrap gap-2">
              <UButton v-for="contact in contacts" :key="contact.label" :to="contact.to" :icon="contact.icon" :label="contact.label" :target="contact.to.startsWith('https') ? '_blank' : undefined" color="neutral" variant="subtle" class="flex-1 justify-center" />
            </div>
          </AppPanel>

          <AppPanel v-if="booking.payment" title="Payment">
            <template #actions><PaymentStatusBadge :status="booking.payment.status" /></template>
            <dl class="space-y-2 text-sm">
              <div class="flex justify-between gap-4"><dt class="text-muted">Total</dt><dd class="tabular-nums text-highlighted">{{ formatMoney(booking.payment.amountMinor, booking.payment.currency) }}</dd></div>
              <div v-if="booking.payment.depositMinor" class="flex justify-between gap-4"><dt class="text-muted">Deposit</dt><dd class="tabular-nums text-highlighted">{{ formatMoney(booking.payment.depositMinor, booking.payment.currency) }}</dd></div>
              <div class="flex justify-between gap-4"><dt class="text-muted">Received</dt><dd class="tabular-nums text-highlighted">{{ formatMoney(booking.payment.paidMinor, booking.payment.currency) }}</dd></div>
              <div v-if="booking.payment.refundedMinor" class="flex justify-between gap-4"><dt class="text-muted">Refunded</dt><dd class="tabular-nums text-highlighted">{{ formatMoney(booking.payment.refundedMinor, booking.payment.currency) }}</dd></div>
              <div class="flex justify-between gap-4 border-t border-default pt-2 font-semibold"><dt class="text-toned">Outstanding</dt><dd class="tabular-nums text-highlighted">{{ formatMoney(booking.payment.outstandingMinor, booking.payment.currency) }}</dd></div>
            </dl>
            <UButton :to="`/dashboard/payments/${booking.payment.id}`" label="Open payment" color="neutral" variant="subtle" block class="mt-4" />
          </AppPanel>
        </div>
      </div>

      <BookingRescheduleModal v-if="canWrite && booking.canReschedule" v-model:open="rescheduleOpen" :booking="booking" @rescheduled="onRescheduled" />
    </template>
  </div>
</template>
