<script setup lang="ts">
import type { ButtonProps, FormError } from '@nuxt/ui'
import type { AvailabilityDto, CreatedBookingDto } from '#shared/types/api'
import { publicBookingInput } from '#shared/schemas/booking'
import type { BookingDraft } from '~/composables/useBookingDraft'

definePageMeta({
  layout: false,
  // One page instance for every step: only the query changes.
  key: route => `book-${String(route.params.slug)}`,
  validate: route => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(route.params.slug))
})

type Step = 'service' | 'staff' | 'time' | 'details' | 'review'
const STEP_TITLES: Record<Step, string> = {
  service: 'Choose a service',
  staff: 'Who would you like?',
  time: 'Pick a date and time',
  details: 'Your details',
  review: 'Check and book'
}
const DETAILS_FORM_ID = 'booking-details'

const route = useRoute()
const slug = String(route.params.slug)
const { business, isMissing, retry } = await usePublicBusiness(slug)
useBrandTheme(() => business.value?.brandColor)
if (business.value) {
  const { origin } = useRequestURL()
  useHead({ title: `Book with ${business.value.name}`, titleTemplate: null, link: [{ rel: 'canonical', href: `${origin}/${slug}` }] })
  useSeoMeta({ description: businessMetaDescription(business.value), robots: 'noindex, follow' })
}

const linkedServiceId = business.value?.services.find(s => s.id === route.query.service)?.id ?? null
const { draft, restored, idempotencyKey, clearDraft } = useBookingDraft(slug, linkedServiceId)

const service = computed(() => business.value?.services.find(s => s.id === draft.value.serviceId) ?? null)
const hasStaffChoice = computed(() => (business.value?.staff.length ?? 0) > 1)
const staffName = computed(() => hasStaffChoice.value
  ? business.value?.staff.find(s => s.id === draft.value.staffId)?.name ?? 'Anyone available'
  : null)

// ───── Steps. The URL holds the step so the browser's back button works. ─────

const steps = computed<Step[]>(() => ['service', ...(hasStaffChoice.value ? ['staff' as const] : []), 'time', 'details', 'review'])

const reachable: Record<Step, () => boolean> = {
  service: () => true,
  staff: () => !!service.value,
  time: () => !!service.value,
  details: () => !!service.value && !!draft.value.startsAt,
  review: () => reachable.details() && publicBookingInput.shape.customer.safeParse(draft.value.customer).success
}

const step = computed<Step>(() => {
  const requested = steps.value.find(s => s === route.query.step) ?? (service.value ? steps.value[1]! : 'service')
  const candidates = steps.value.slice(0, steps.value.indexOf(requested) + 1)
  return candidates.findLast(s => reachable[s]())!
})
const stepIndex = computed(() => steps.value.indexOf(step.value))

async function goTo(target: Step, options: { replace?: boolean } = {}) {
  await navigateTo({ query: { ...(draft.value.serviceId && { service: draft.value.serviceId }), step: target } }, options)
}
const goNext = () => goTo(steps.value[stepIndex.value + 1]!)

const router = useRouter()
async function goBack() {
  const previousEntry = router.options.history.state.back
  if (typeof previousEntry === 'string' && previousEntry.startsWith(`/${slug}`)) return router.back()
  if (stepIndex.value > 0) return goTo(steps.value[stepIndex.value - 1]!, { replace: true })
  await navigateTo(`/${slug}`, { replace: true })
}

const heading = useTemplateRef<HTMLElement>('heading')
const announceSteps = ref(false)
onMounted(async () => {
  forgetMissingStaff()
  await nextTick()
  announceSteps.value = true
})
watch(step, async () => {
  if (!announceSteps.value) return
  await nextTick()
  window.scrollTo({ top: 0 })
  heading.value?.focus({ preventScroll: true })
})

// ───── Choices ─────

/** Asking for someone who no longer takes bookings would make every request fail. */
function forgetMissingStaff() {
  if (!business.value?.staff.some(s => s.id === draft.value.staffId)) draft.value.staffId = null
}

/** Why the visitor was sent back to an earlier step. */
const notice = ref<{ title: string, text: string } | null>(null)

function chooseService(serviceId: string) {
  notice.value = null
  if (serviceId !== draft.value.serviceId) Object.assign(draft.value, { serviceId, startsAt: null })
  // Not `goNext`: choosing a service already moves `step` on when the URL names none.
  return goTo(steps.value[1]!)
}
function chooseStaff(staffId: string | null) {
  if (staffId !== draft.value.staffId) Object.assign(draft.value, { staffId, startsAt: null })
  return goTo('time')
}

const loadSlots = (range: { from: string, to: string }) =>
  $fetch<AvailabilityDto>(`/api/public/${slug}/availability`, {
    query: { serviceId: draft.value.serviceId, staffId: draft.value.staffId ?? undefined, ...range }
  })

const startsAt = computed({
  get: () => draft.value.startsAt,
  set: (value) => {
    draft.value.startsAt = value
    if (value) notice.value = null
  }
})

const detailErrors = ref<FormError[]>([])
function saveDetails(details: Pick<BookingDraft, 'customer' | 'note'>) {
  Object.assign(draft.value, details)
  detailErrors.value = []
  return goNext()
}

// ───── Submit ─────

const { leaving, pay } = useCheckout()
const paysDeposit = computed(() => !!business.value?.onlinePayment && !!service.value?.depositMinor)
const submitting = ref(false)
const submitError = ref<{ title: string, text: string } | null>(null)
watch(step, () => {
  submitError.value = null
})

async function submit() {
  if (submitting.value || leaving.value) return
  submitting.value = true
  submitError.value = null
  try {
    const { serviceId, staffId, customer, note } = draft.value
    const { token } = await $fetch<CreatedBookingDto>(`/api/public/${slug}/bookings`, {
      method: 'POST',
      body: { serviceId, staffId, startsAt: draft.value.startsAt, customer, note, idempotencyKey: idempotencyKey() }
    })
    const depositNow = paysDeposit.value
    clearDraft()
    // The booking exists either way, so if the payment page cannot be opened its own page offers to pay.
    if (depositNow && await pay(`/api/public/bookings/${encodeURIComponent(token)}/pay`, { pay: 'deposit' }).then(() => true, () => false)) return
    // Replace, so "back" does not return to a form that was already sent.
    await navigateTo({ path: `/booking/${token}`, query: { new: '1' } }, { replace: true })
  } catch (error) {
    await handleFailure(error)
  } finally {
    submitting.value = false
  }
}

async function handleFailure(error: unknown) {
  const { code, message, fields = {} } = toApiError(error)

  if (code === 'SLOT_UNAVAILABLE' || fields.startsAt) {
    draft.value.startsAt = null
    notice.value = { title: 'That time was just taken', text: 'Nothing has been booked. Your details are saved, so just pick another time.' }
    return goTo('time', { replace: true })
  }
  if (code === 'NOT_FOUND') {
    await retry()
    forgetMissingStaff()
    notice.value = { title: 'Your choice is no longer offered', text: 'Nothing has been booked. Please choose again.' }
    return goTo('service', { replace: true })
  }
  const customerErrors = Object.entries(fields).map(([name, text]) => ({ name: name.replace('customer.', ''), message: text }))
  if (code === 'VALIDATION_FAILED' && customerErrors.length) {
    detailErrors.value = customerErrors
    return goTo('details', { replace: true })
  }
  submitError.value = code === 'NETWORK'
    // The request may have arrived even though the reply did not.
    ? { title: 'We did not get a reply', text: 'Check your connection and try again. If the first attempt went through, you will not be booked twice.' }
    : { title: 'Your booking was not made', text: message }
  // On a phone the button is fixed to the bottom; the explanation is at the top.
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const primaryAction = computed<ButtonProps & { form?: string }>(() => {
  // Lives outside the form (in the bottom bar), so it submits by the form's id.
  if (step.value === 'details') return { label: 'Continue', type: 'submit', form: DETAILS_FORM_ID }
  if (step.value === 'review') return { label: paysDeposit.value ? 'Book and pay deposit' : 'Book appointment', onClick: submit, loading: submitting.value || leaving.value }
  return { label: 'Continue', onClick: goNext, disabled: !restored.value || !reachable[steps.value[stepIndex.value + 1]!]() }
})
</script>

<template>
  <PublicBusinessUnavailable v-if="!business" :missing="isMissing" @retry="retry" />

  <PublicShell v-else-if="!business.bookingEnabled || !business.services.length" :business="business" :powered-by="business.showBranding">
    <PublicNotice
      icon="i-lucide-calendar-off"
      title="Online booking is not available"
      :description="`${business.name} is not taking online bookings right now. You can still contact them directly.`"
    >
      <UButton :to="`/${slug}`" label="Contact details" />
    </PublicNotice>
  </PublicShell>

  <PublicShell v-else :business="business" :powered-by="business.showBranding" :bottom-bar="!!service">
    <div class="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div class="min-w-0">
        <div class="mb-6">
          <UButton icon="i-lucide-arrow-left" label="Back" color="neutral" variant="ghost" class="-ms-3 mb-2 min-h-11" @click="goBack" />
          <div class="mb-4 flex gap-1.5" aria-hidden="true">
            <span
              v-for="(name, index) in steps"
              :key="name"
              class="h-1 flex-1 rounded-full transition-colors"
              :class="index <= stepIndex ? 'bg-primary' : 'bg-accented'"
            />
          </div>
          <p class="text-sm text-muted">Step {{ stepIndex + 1 }} of {{ steps.length }}</p>
          <h1 ref="heading" tabindex="-1" class="mt-0.5 text-2xl font-semibold tracking-tight text-highlighted outline-none">{{ STEP_TITLES[step] }}</h1>
        </div>

        <PublicAlert v-if="notice && (step === 'service' || step === 'time')" class="mb-4" color="warning" icon="i-lucide-calendar-x" :title="notice.title" :description="notice.text" role="alert" />

        <ul v-if="step === 'service'" class="space-y-3">
          <li v-for="item in business.services" :key="item.id">
            <PublicOptionButton :selected="item.id === draft.serviceId" @click="chooseService(item.id)">
              <img v-if="item.imageUrl" :src="item.imageUrl" width="56" height="56" loading="lazy" decoding="async" alt="" class="size-14 shrink-0 rounded-lg bg-elevated object-cover">
              <span class="min-w-0">
                <span class="block font-medium text-highlighted">{{ item.name }}</span>
                <span class="mt-0.5 block text-sm text-muted">
                  {{ item.priceMinor ? formatMoney(item.priceMinor, business.currency) : 'Free' }} · {{ formatDuration(item.durationMinutes) }}
                </span>
              </span>
            </PublicOptionButton>
          </li>
        </ul>

        <ul v-else-if="step === 'staff'" class="space-y-3">
          <li>
            <PublicOptionButton :selected="draft.staffId === null" @click="chooseStaff(null)">
              <span class="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10"><UIcon name="i-lucide-users" class="size-5 text-primary" /></span>
              <span>
                <span class="block font-medium text-highlighted">Anyone available</span>
                <span class="mt-0.5 block text-sm text-muted">Shows the most times</span>
              </span>
            </PublicOptionButton>
          </li>
          <li v-for="person in business.staff" :key="person.id">
            <PublicOptionButton :selected="draft.staffId === person.id" @click="chooseStaff(person.id)">
              <UAvatar :alt="person.name" size="xl" />
              <span class="min-w-0">
                <span class="block font-medium text-highlighted">{{ person.name }}</span>
                <span v-if="person.title" class="mt-0.5 block text-sm text-muted">{{ person.title }}</span>
              </span>
            </PublicOptionButton>
          </li>
        </ul>

        <div v-else-if="step === 'time'" class="glass p-4 sm:p-6">
          <PublicSlotPicker v-if="restored" v-model="startsAt" :load="loadSlots" :timezone="business.timezone" :max-advance-days="business.maxAdvanceDays" />
          <USkeleton v-else class="h-96 rounded-xl" />
        </div>

        <div v-else-if="step === 'details'" class="glass p-4 sm:p-6">
          <PublicDetailsForm
            :id="DETAILS_FORM_ID"
            :draft="draft"
            :business-name="business.name"
            :server-errors="detailErrors"
            @edit="Object.assign(draft, $event)"
            @submit="saveDetails"
          />
        </div>

        <div v-else-if="service" class="space-y-4">
          <PublicAlert v-if="submitError" :title="submitError.title" :description="submitError.text" role="alert" />
          <div class="glass p-4 sm:p-6">
            <PublicBookingSummary :business="business" :service="service" :staff-name="staffName" :starts-at="draft.startsAt" />
          </div>
          <div class="glass flex items-start justify-between gap-4 p-4 text-sm sm:p-6">
            <div class="min-w-0 space-y-0.5 break-words">
              <h2 class="mb-1 font-semibold text-highlighted">Your details</h2>
              <p class="text-toned">{{ draft.customer.name }}</p>
              <p class="text-toned">{{ draft.customer.phone }}</p>
              <p class="text-toned">{{ draft.customer.email }}</p>
              <p v-if="draft.note" class="pt-1 whitespace-pre-line text-muted">{{ draft.note }}</p>
            </div>
            <UButton label="Edit" color="neutral" variant="subtle" class="min-h-11" aria-label="Edit your details" @click="goTo('details')" />
          </div>
          <div v-if="service.depositMinor" class="glass flex gap-3 p-4 text-sm sm:p-6">
            <UIcon name="i-lucide-wallet" class="mt-0.5 size-5 shrink-0 text-primary" />
            <p class="text-toned">
              {{ business.name }} asks for a deposit of <strong class="font-semibold text-highlighted">{{ formatMoney(service.depositMinor, business.currency) }}</strong>.
              <template v-if="paysDeposit">You pay it next, by card or transfer on Paystack's secure page.</template>
              <template v-else>You pay it to them directly, not on this page, and they confirm your booking.</template>
            </p>
          </div>
          <PublicPayLater v-else-if="service.priceMinor" :business-name="business.name" class="glass p-4 sm:p-6" />
          <div v-if="business.cancellationPolicy" class="glass p-4 text-sm sm:p-6">
            <h2 class="mb-1 font-semibold text-highlighted">Cancellation policy</h2>
            <p class="whitespace-pre-line text-muted">{{ business.cancellationPolicy }}</p>
          </div>
          <p class="text-sm text-muted">
            Your details are shared with {{ business.name }} to manage this appointment.
            <NuxtLink to="/privacy" target="_blank" class="text-primary underline underline-offset-2">Privacy</NuxtLink>
          </p>
        </div>

        <UButton
          v-if="service && step !== 'service' && step !== 'staff'"
          v-bind="primaryAction"
          size="xl"
          class="mt-6 hidden min-h-11 px-8 lg:inline-flex"
        />
      </div>

      <aside v-if="service && step !== 'review'" class="glass sticky top-6 hidden p-5 lg:block" aria-label="Booking summary">
        <PublicBookingSummary :business="business" :service="service" :staff-name="staffName" :starts-at="draft.startsAt" />
      </aside>
    </div>

    <div v-if="service" class="fixed inset-x-0 bottom-0 z-30 border-t border-default bg-default/90 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden">
      <div class="mx-auto flex max-w-5xl items-center gap-4">
        <div class="min-w-0 flex-1 text-sm">
          <p class="truncate font-medium text-highlighted">{{ service.name }}</p>
          <p v-if="draft.startsAt" class="truncate text-muted tabular-nums">
            {{ formatInZone(draft.startsAt, business.timezone, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }}
          </p>
          <p v-else class="text-muted tabular-nums">{{ service.priceMinor ? formatMoney(service.priceMinor, business.currency) : 'Free' }}</p>
        </div>
        <UButton v-bind="primaryAction" size="xl" class="min-h-12 shrink-0 px-5" />
      </div>
    </div>
  </PublicShell>
</template>
