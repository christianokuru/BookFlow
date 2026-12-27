<script setup lang="ts">
import type { PublicBookingDto } from '#shared/types/api'

definePageMeta({ layout: false })

const route = useRoute()
const endpoint = `/api/public/bookings/${encodeURIComponent(String(route.params.token))}`

useHead({ title: 'Your booking', titleTemplate: null })
usePrivatePage()
const event = useRequestEvent()

const { data: booking, error, refresh } = await useFetch<PublicBookingDto>(endpoint, { key: 'public-booking' })
const isMissing = computed(() => error.value?.statusCode === 404)
if (event && error.value) setResponseStatus(event, isMissing.value ? 404 : 503)
useBrandTheme(() => booking.value?.business.brandColor)

// Taken once by the server, so the first client render agrees with the HTML.
const openedAt = useState('public-booking-opened-at', () => Date.now())
const isNew = computed(() => route.query.new === '1')
const zone = computed(() => booking.value!.business.timezone)
const isOpen = computed(() => booking.value?.status === 'pending' || booking.value?.status === 'confirmed')
const isUpcoming = computed(() => isOpen.value && Date.parse(booking.value!.startsAt) > openedAt.value)

const justMoved = ref(false)
const headline = computed(() => {
  const { status, business, customerEmail } = booking.value!
  const emailed = customerEmail ? ` We will email ${customerEmail} when they reply.` : ''
  switch (status) {
    case 'pending':
      return {
        icon: 'i-lucide-hourglass',
        tone: 'border-warning/40 bg-warning/10 text-warning',
        title: justMoved.value ? 'New time requested' : isNew.value ? 'Request sent' : 'Waiting for confirmation',
        text: !isUpcoming.value ? `${business.name} did not confirm this request before its time passed.` : `This booking is not confirmed yet. The time is held for you while ${business.name} reviews it.${emailed}`
      }
    case 'confirmed':
      return {
        icon: 'i-lucide-calendar-check',
        tone: 'border-success/40 bg-success/10 text-success',
        title: justMoved.value ? 'Your booking has moved' : isNew.value ? 'You are booked' : 'Booking confirmed',
        text: isUpcoming.value ? `${business.name} is expecting you.` : 'The time of this appointment has passed.'
      }
    case 'cancelled':
      return {
        icon: 'i-lucide-calendar-x',
        tone: 'border-accented bg-elevated text-muted',
        title: 'Booking cancelled',
        text: 'This time has been released. You can book another whenever you like.'
      }
    case 'completed':
      return {
        icon: 'i-lucide-circle-check',
        tone: 'border-success/40 bg-success/10 text-success',
        title: 'Appointment completed',
        text: `Thank you for visiting ${business.name}.`
      }
    default:
      return {
        icon: 'i-lucide-user-x',
        tone: 'border-accented bg-elevated text-muted',
        title: 'Marked as missed',
        text: `If this is a mistake, please contact ${business.name}.`
      }
  }
})

const depositDue = computed(() => Math.max(0, booking.value!.depositMinor - booking.value!.paidMinor))
const contactMessage = computed(() => `Hello ${booking.value!.business.name}, this is about my booking ${booking.value!.reference}.`)

/** Why the change buttons are missing, in the customer's terms. */
const changeNote = computed(() => {
  const { canCancel, canReschedule, changeWindowHours, startsAt, business } = booking.value!
  if (!isUpcoming.value || (canCancel && canReschedule)) return null
  const windowPassed = Date.parse(startsAt) - openedAt.value < changeWindowHours * 3_600_000
  if (windowPassed) {
    return `Online changes close ${changeWindowHours} ${changeWindowHours === 1 ? 'hour' : 'hours'} before the appointment. Please contact ${business.name} directly.`
  }
  if (!canCancel && !canReschedule) return `To change or cancel, please contact ${business.name} directly.`
  return canCancel ? `To move this booking, please contact ${business.name} directly.` : `To cancel, please contact ${business.name} directly.`
})

// ───── Paying online ─────

const { leaving, pay } = useCheckout()
const paidBefore = booking.value?.paidMinor ?? 0
const outcome = useCheckoutOutcome(refresh, () => (booking.value?.paidMinor ?? 0) > paidBefore, () => !!booking.value?.paidMinor)
const payError = ref<string | null>(null)
async function payOnline(part: 'deposit' | 'balance') {
  payError.value = null
  await pay(`${endpoint}/pay`, { pay: part }).catch((error) => { payError.value = toApiError(error).message })
}

const cancelOpen = ref(false)
const rescheduling = ref(false)
const rejection = ref<string | null>(null)
const heading = useTemplateRef<HTMLElement>('heading')

async function applyChange(updated: PublicBookingDto, moved: boolean) {
  booking.value = updated
  justMoved.value = moved
  rescheduling.value = false
  rejection.value = null
  await nextTick()
  window.scrollTo({ top: 0, behavior: 'smooth' })
  heading.value?.focus({ preventScroll: true })
}
async function explainRejection(message: string) {
  rescheduling.value = false
  rejection.value = message
  await refresh()
}
</script>

<template>
  <PublicShell v-if="!booking">
    <PublicNotice
      v-if="isMissing"
      icon="i-lucide-link-2-off"
      title="This booking link does not work"
      description="It may have been copied incompletely. Open it again from your confirmation email, or contact the business."
    />
    <PublicNotice
      v-else
      icon="i-lucide-cloud-off"
      title="We could not load your booking"
      description="Your booking is not affected. Check your connection and try again."
    >
      <UButton label="Try again" icon="i-lucide-refresh-cw" @click="refresh()" />
    </PublicNotice>
  </PublicShell>

  <PublicShell v-else :business="booking.business" :powered-by="booking.business.showBranding">
    <PublicAlert v-if="booking.business.suspended" class="mb-6" color="warning" title="BookFlow has suspended this business" description="Please do not send them money in advance. Contact them to check that your appointment still stands, or cancel it." role="alert" />
    <PublicAlert v-if="outcome === 'paid'" class="mb-6" color="success" icon="i-lucide-circle-check" title="Payment received" :description="`Thank you. ${booking.business.name} can see your payment.`" role="status" />
    <PublicAlert v-else-if="outcome === 'pending'" class="mb-6" color="warning" icon="i-lucide-hourglass" title="We are confirming your payment" description="This can take a few minutes. You do not need to pay again; this page updates by itself." role="status" />
    <PublicAlert v-else-if="outcome === 'unpaid'" class="mb-6" color="warning" title="Payment not completed" description="No payment has reached us. Your booking is not affected, and you can try again below." role="status" />
    <PublicAlert v-if="rejection" class="mb-6" color="warning" title="Your booking was not changed" :description="rejection" role="alert" />

    <div class="flex items-start gap-4">
      <span class="grid size-12 shrink-0 place-items-center rounded-2xl border sm:size-14" :class="headline.tone">
        <UIcon :name="headline.icon" class="size-6 sm:size-7" />
      </span>
      <div class="min-w-0">
        <h1 ref="heading" tabindex="-1" class="text-2xl font-semibold tracking-tight text-highlighted outline-none sm:text-3xl">{{ headline.title }}</h1>
        <p class="mt-1.5 max-w-prose break-words text-muted">{{ headline.text }}</p>
      </div>
    </div>

    <div class="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0 space-y-5">
        <PublicReschedulePanel
          v-if="rescheduling"
          :endpoint="endpoint"
          :booking="booking"
          @close="rescheduling = false"
          @rescheduled="applyChange($event, true)"
          @rejected="explainRejection"
        />

        <section v-else class="glass overflow-hidden" aria-labelledby="appointment">
          <div class="border-b border-default p-5 sm:p-6">
            <h2 id="appointment" class="text-sm text-muted">Appointment</h2>
            <p class="mt-1 text-xl font-semibold text-highlighted" :class="{ 'line-through decoration-2 opacity-60': booking.status === 'cancelled' }">
              {{ formatInZone(booking.startsAt, zone, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }}
            </p>
            <p class="mt-0.5 text-toned tabular-nums" :class="{ 'line-through opacity-60': booking.status === 'cancelled' }">
              {{ formatInZone(booking.startsAt, zone, { hour: '2-digit', minute: '2-digit' }) }} – {{ formatInZone(booking.endsAt, zone, { hour: '2-digit', minute: '2-digit' }) }}
              <span class="text-muted">({{ timezoneLabel(zone) }})</span>
            </p>
          </div>
          <dl class="grid grid-cols-2 gap-x-6 gap-y-4 p-5 text-sm sm:p-6">
            <div>
              <dt class="text-muted">Service</dt>
              <dd class="font-medium text-highlighted">{{ booking.serviceName }}</dd>
              <dd class="text-muted">{{ formatDuration(booking.durationMinutes) }}</dd>
            </div>
            <div>
              <dt class="text-muted">With</dt>
              <dd class="font-medium text-highlighted">{{ booking.staffName }}</dd>
            </div>
            <div>
              <dt class="text-muted">Booked for</dt>
              <dd class="font-medium break-words text-highlighted">{{ booking.customerName }}</dd>
            </div>
            <div>
              <dt class="text-muted">Reference</dt>
              <dd class="font-medium text-highlighted tabular-nums">{{ booking.reference }}</dd>
            </div>
            <div v-if="booking.customerNote" class="col-span-2">
              <dt class="text-muted">Your note</dt>
              <dd class="break-words whitespace-pre-line text-toned">{{ booking.customerNote }}</dd>
            </div>
          </dl>
          <div v-if="isUpcoming" class="space-y-3 border-t border-default p-5 sm:p-6">
            <PublicAddToCalendar :booking="booking" />
            <div v-if="booking.canReschedule || booking.canCancel" class="flex flex-wrap gap-2">
              <UButton v-if="booking.canReschedule" label="Change time" icon="i-lucide-calendar-clock" class="min-h-11 flex-1 justify-center" @click="() => { rescheduling = true }" />
              <UButton v-if="booking.canCancel" label="Cancel booking" color="error" variant="subtle" class="min-h-11 flex-1 justify-center" @click="() => { cancelOpen = true }" />
            </div>
            <p v-if="changeNote" class="flex gap-2 text-sm text-muted">
              <UIcon name="i-lucide-info" class="mt-0.5 size-4 shrink-0" /> {{ changeNote }}
            </p>
          </div>
          <div v-else-if="!isOpen" class="border-t border-default p-5 sm:p-6">
            <UButton :to="`/${booking.business.slug}`" label="Book again" icon="i-lucide-calendar-plus" class="min-h-11" />
          </div>
        </section>

        <AppPanel v-if="isUpcoming && booking.business.bookingInstructions" title="Before you arrive">
          <p class="text-sm whitespace-pre-line text-toned">{{ booking.business.bookingInstructions }}</p>
        </AppPanel>
        <AppPanel v-if="isOpen && booking.business.cancellationPolicy" title="Cancellation policy">
          <p class="text-sm whitespace-pre-line text-muted">{{ booking.business.cancellationPolicy }}</p>
        </AppPanel>
      </div>

      <div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-1">
        <AppPanel title="Payment">
          <dl class="space-y-2 text-sm tabular-nums">
            <div class="flex justify-between gap-4">
              <dt class="text-muted">Price</dt>
              <dd class="font-medium text-highlighted">{{ booking.priceMinor ? formatMoney(booking.priceMinor, booking.currency) : 'Free' }}</dd>
            </div>
            <div v-if="booking.paidMinor" class="flex justify-between gap-4">
              <dt class="text-muted">Received</dt>
              <dd class="font-medium text-success">{{ formatMoney(booking.paidMinor, booking.currency) }}</dd>
            </div>
            <div v-if="isOpen && depositDue" class="flex justify-between gap-4">
              <dt class="text-muted">Deposit due</dt>
              <dd class="font-semibold text-highlighted">{{ formatMoney(depositDue, booking.currency) }}</dd>
            </div>
            <div v-if="isOpen && booking.paidMinor && booking.outstandingMinor" class="flex justify-between gap-4 border-t border-default pt-2">
              <dt class="text-muted">Balance</dt>
              <dd class="font-medium text-highlighted">{{ formatMoney(booking.outstandingMinor, booking.currency) }}</dd>
            </div>
          </dl>
          <div v-if="booking.canPayOnline && outcome !== 'pending'" class="mt-4 space-y-2">
            <PublicAlert v-if="payError" title="We could not start the payment" :description="payError" role="alert" />
            <UButton
              v-if="depositDue"
              :label="`Pay ${formatMoney(depositDue, booking.currency)} deposit`"
              icon="i-lucide-credit-card"
              block
              class="min-h-11"
              :loading="leaving"
              @click="payOnline('deposit')"
            />
            <UButton
              v-if="booking.outstandingMinor > depositDue"
              :label="`Pay ${formatMoney(booking.outstandingMinor, booking.currency)} ${booking.paidMinor ? 'balance' : 'in full'}`"
              :color="depositDue ? 'neutral' : 'primary'"
              :variant="depositDue ? 'subtle' : 'solid'"
              :icon="depositDue ? undefined : 'i-lucide-credit-card'"
              block
              class="min-h-11"
              :disabled="leaving"
              @click="payOnline('balance')"
            />
            <p class="flex gap-2 text-xs text-muted"><UIcon name="i-lucide-lock" class="mt-px size-3.5 shrink-0" /> You pay by card or transfer on Paystack's secure page.</p>
          </div>
          <p v-else-if="isOpen && depositDue && !booking.canPayOnline" class="mt-4 text-sm text-muted">
            Your deposit has not been received yet. Pay {{ booking.business.name }} directly and quote <span class="whitespace-nowrap text-toned">{{ booking.reference }}</span>; message them if you need their payment details.
          </p>
          <PublicPayLater v-else-if="isOpen && booking.outstandingMinor && !booking.canPayOnline" :business-name="booking.business.name" class="mt-4" />
        </AppPanel>
        <AppPanel :title="booking.business.name">
          <PublicContactLinks :business="booking.business" :message="contactMessage" />
        </AppPanel>
      </div>
    </div>

    <p class="mt-8 flex gap-2 text-sm text-muted">
      <UIcon name="i-lucide-lock" class="mt-0.5 size-4 shrink-0" />
      Keep this page's link to yourself. Anyone who has it can view or change this booking.
    </p>

    <PublicCancelModal v-model:open="cancelOpen" :endpoint="endpoint" :booking="booking" @cancelled="applyChange($event, false)" @rejected="explainRejection" />
  </PublicShell>
</template>
