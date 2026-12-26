<script setup lang="ts">
import type { BookingDetailDto, PaymentDetailDto } from '#shared/types/api'

const props = defineProps<{ paymentId: string }>()
const { api, business, can } = useBusiness()
const { data: payment, error, refresh } = useFetch<PaymentDetailDto>(() => `${api.value}/payments/${props.paymentId}`)
// The payment only knows its booking's id; the customer and service come from the booking itself.
const { data: booking, execute: loadBooking } = useFetch<BookingDetailDto>(() => `${api.value}/bookings/${payment.value?.bookingId}`, { immediate: false, watch: false })
watch(() => payment.value?.bookingId, (id) => { if (id) void loadBooking() }, { immediate: true })

const figures = computed(() => {
  const p = payment.value
  if (!p) return []
  const money = (minor: number) => formatMoney(minor, p.currency)
  return [
    { label: 'Price', value: money(p.amountMinor), icon: 'i-lucide-tag', hint: p.depositMinor ? `${money(p.depositMinor)} deposit` : 'No deposit' },
    { label: 'Received', value: money(p.paidMinor), icon: 'i-lucide-arrow-down-left' },
    { label: 'Refunded', value: money(p.refundedMinor), icon: 'i-lucide-arrow-up-right' },
    { label: 'Outstanding', value: money(p.outstandingMinor), icon: 'i-lucide-scale', accent: p.outstandingMinor ? 'primary' as const : 'none' as const, hint: p.outstandingMinor ? 'Still to collect' : 'Nothing owed' }
  ]
})

const recordOpen = ref(false)
const recordKind = ref<'payment' | 'refund'>('payment')
function openRecord(kind: 'payment' | 'refund') {
  recordKind.value = kind
  recordOpen.value = true
}
</script>

<template>
  <div>
    <SettingsBackLink to="/dashboard/payments" label="Payments" />

    <AppPanel v-if="error">
      <AppEmptyState v-if="error.statusCode === 404" icon="i-lucide-wallet" title="Payment not found" description="It may belong to another business." />
      <AppErrorState v-else :message="toApiError(error).message" @retry="refresh()" />
    </AppPanel>
    <div v-else-if="!payment" class="space-y-6" role="status" aria-label="Loading">
      <USkeleton class="h-14 w-72" />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4"><USkeleton v-for="n in 4" :key="n" class="h-28 rounded-2xl" /></div>
      <USkeleton class="h-72 rounded-2xl" />
    </div>

    <template v-else>
      <header class="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-3">
            <h1 class="text-2xl font-semibold tracking-tight text-highlighted">{{ booking?.customer.name ?? 'Payment' }}</h1>
            <PaymentStatusBadge :status="payment.status" />
          </div>
          <p v-if="booking" class="mt-1 text-sm text-muted">
            {{ booking.serviceName }} · {{ formatInZone(booking.startsAt, business!.timezone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }} ·
            <NuxtLink :to="`/dashboard/bookings/${booking.id}`" class="font-medium whitespace-nowrap text-primary underline-offset-4 hover:underline">{{ booking.reference }}</NuxtLink>
          </p>
        </div>
        <div v-if="can('payments:write')" class="flex flex-wrap gap-2">
          <UButton v-if="payment.paidMinor > payment.refundedMinor" icon="i-lucide-undo-2" color="neutral" variant="subtle" label="Record refund" @click="openRecord('refund')" />
          <UButton v-if="payment.outstandingMinor" icon="i-lucide-plus" label="Record payment" @click="openRecord('payment')" />
        </div>
      </header>

      <UAlert
        v-if="booking?.status === 'cancelled'"
        class="mb-6"
        color="neutral"
        variant="subtle"
        icon="i-lucide-ban"
        title="This booking was cancelled"
        :description="payment.paidMinor > payment.refundedMinor ? 'Nothing more is owed. If you return the money you received, record it as a refund.' : 'Nothing is owed for it.'"
      />

      <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AppStatCard v-for="figure in figures" :key="figure.label" v-bind="figure" />
      </div>
      <PaymentsLedger :transactions="payment.transactions" :currency="payment.currency" />

      <PaymentsRecordModal v-if="can('payments:write')" v-model:open="recordOpen" :payment="payment" :kind="recordKind" @recorded="payment = $event" @uncertain="refresh()" />
    </template>
  </div>
</template>
