<script setup lang="ts">
import type { PlanDto, SubscriptionDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const { api, business, can } = useBusiness()
const canChange = can('billing:write')
const { data: subscription, error: subscriptionError, refresh: refreshSubscription } = useFetch<SubscriptionDto>(() => `${api.value}/subscription`)
const { data: plans, error: plansError, refresh: refreshPlans } = useFetch<PlanDto[]>('/api/plans')
const error = computed(() => subscriptionError.value ?? plansError.value)
const retry = () => Promise.all([refreshSubscription(), refreshPlans()])

const day = (iso: string) => formatInZone(iso, business.value!.timezone, { day: 'numeric', month: 'long', year: 'numeric' })
const requested = computed(() => plans.value?.find(plan => plan.id === subscription.value?.requestedPlanId) ?? null)
const isDowngrade = (plan: PlanDto) => plan.priceMinor < (subscription.value?.plan.priceMinor ?? 0)

const planState = (plan: PlanDto) => {
  if (plan.id === subscription.value?.plan.id) return 'current'
  return plan.id === requested.value?.id ? 'requested' : 'available'
}
const periodNote = computed(() => {
  const s = subscription.value
  if (!s) return ''
  if (s.status === 'past_due') return `Your paid plan ended on ${day(s.currentPeriodEnd!)}, so the Free limits apply until it is renewed.`
  return s.currentPeriodEnd ? `Paid until ${day(s.currentPeriodEnd)}.` : 'No end date.'
})
const requestNote = computed(() => {
  const s = subscription.value
  if (!s || !requested.value) return ''
  if (requested.value.id === 'free') return `You keep ${s.plan.name} until ${s.currentPeriodEnd ? day(s.currentPeriodEnd) : 'the change is applied'}, then move to Free.`
  return 'It becomes active after we confirm your payment. Until then your current plan and limits stay the same.'
})

/** What the business already uses beyond the limits of the plan being considered. */
function excess(plan: PlanDto): string[] {
  const usage = subscription.value!.usage
  return [
    { used: usage.bookingsThisMonth, limit: plan.maxBookingsPerMonth, what: 'bookings this month' },
    { used: usage.services, limit: plan.maxServices, what: 'services' },
    { used: usage.staff, limit: plan.maxStaff, what: 'staff calendars' }
  ].flatMap(({ used, limit, what }) => limit !== null && used > limit ? [`You have ${used} ${what}; ${plan.name} includes ${limit}.`] : [])
}

const choice = ref<PlanDto | null>(null)
const choiceOpen = computed({ get: () => !!choice.value, set: (isOpen) => { if (!isOpen) choice.value = null } })
const { pending, error: requestError, run, clearError } = useAction()
watch(choice, clearError)

async function requestChange() {
  const planId = choice.value?.id
  if (!planId) return
  const done = await run(async () => {
    subscription.value = await $fetch<SubscriptionDto>(`${api.value}/subscription/change`, { method: 'POST', body: { planId } })
  }, { success: 'Request recorded' })
  if (done) choice.value = null
}
const { pending: withdrawing, run: runWithdraw } = useAction({ toast: true })
const withdraw = () => runWithdraw(async () => {
  subscription.value = await $fetch<SubscriptionDto>(`${api.value}/subscription/change`, { method: 'DELETE' })
}, { success: 'Request withdrawn' })
</script>

<template>
  <div>
    <AppPageHeader title="Billing" description="Your BookFlow subscription. Money from your customers is under Payments." />

    <AppPanel v-if="error">
      <AppErrorState :message="toApiError(error).message" @retry="retry" />
    </AppPanel>
    <div v-else-if="!subscription || !plans" class="space-y-6" role="status" aria-label="Loading">
      <USkeleton class="h-48 rounded-2xl" />
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><USkeleton v-for="n in 4" :key="n" class="h-80 rounded-2xl" /></div>
    </div>

    <div v-else class="space-y-6">
      <section v-if="requested" class="glass flex flex-wrap items-center justify-between gap-4 border-warning/40 p-5" aria-label="Pending request">
        <div class="flex min-w-0 items-start gap-3">
          <UIcon name="i-lucide-hourglass" class="mt-0.5 size-5 shrink-0 text-warning" />
          <div class="min-w-0">
            <p class="font-medium text-highlighted">{{ requested.name }} requested<template v-if="subscription.requestedAt"> on {{ day(subscription.requestedAt) }}</template></p>
            <p class="text-sm text-muted">{{ requestNote }}</p>
          </div>
        </div>
        <UButton v-if="canChange" color="neutral" variant="subtle" label="Withdraw request" :loading="withdrawing" @click="() => { withdraw() }" />
      </section>

      <AppPanel :title="`${subscription.plan.name} plan`" :description="periodNote">
        <template #actions>
          <UBadge v-if="subscription.status === 'past_due'" label="Payment due" color="warning" variant="subtle" class="rounded-full" />
          <UBadge v-else-if="subscription.status === 'cancelled'" label="Cancelled" color="neutral" variant="subtle" class="rounded-full" />
          <UBadge v-else label="Active" color="success" variant="subtle" class="rounded-full" />
        </template>
        <div class="grid gap-6 sm:grid-cols-3">
          <BillingUsageMeter label="Bookings this month" :used="subscription.usage.bookingsThisMonth" :limit="subscription.plan.maxBookingsPerMonth" />
          <BillingUsageMeter label="Services" :used="subscription.usage.services" :limit="subscription.plan.maxServices" />
          <BillingUsageMeter label="Active staff calendars" :used="subscription.usage.staff" :limit="subscription.plan.maxStaff" />
        </div>
      </AppPanel>

      <section aria-labelledby="plans-heading">
        <h2 id="plans-heading" class="text-base font-semibold text-highlighted">Plans</h2>
        <p class="mt-0.5 mb-4 text-sm text-muted">
          Online payment is not live yet. Requesting a plan charges nothing: we record it and activate the plan once your payment is confirmed.
          <template v-if="!canChange">Only the owner can request a change.</template>
        </p>
        <ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <BillingPlanCard
            v-for="plan in plans"
            :key="plan.id"
            :plan="plan"
            :state="planState(plan)"
            :can-change="canChange"
            :action-label="isDowngrade(plan) ? 'Request downgrade' : 'Request upgrade'"
            @choose="choice = plan"
          />
        </ul>
      </section>

      <BillingInvoices :invoices="subscription.invoices" :plans="plans" />
    </div>

    <AppConfirmModal
      v-model:open="choiceOpen"
      :title="`Request the ${choice?.name} plan?`"
      :description="choice?.id === 'free'
        ? 'You keep your current plan until the period you paid for ends, then move to Free.'
        : `${choice ? formatMoney(choice.priceMinor, choice.currency) : ''} a month. Nothing is charged now. We record your request and activate the plan after your payment is confirmed.`"
      confirm-label="Send request"
      :loading="pending"
      @confirm="requestChange"
    >
      <div v-if="requestError || (choice && excess(choice).length)" class="space-y-3">
        <SettingsActionError :error="requestError" />
        <UAlert v-if="choice && excess(choice).length" color="warning" variant="subtle" icon="i-lucide-triangle-alert" title="You use more than this plan includes">
          <template #description>
            <p v-for="line in excess(choice)" :key="line">{{ line }}</p>
            <p>Nothing is deleted, but you cannot add more until you are within the limits.</p>
          </template>
        </UAlert>
      </div>
    </AppConfirmModal>
  </div>
</template>
