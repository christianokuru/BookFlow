<script setup lang="ts">
import type { VerificationDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const { api, business } = useBusiness()
const { data: verification, error, refresh } = useFetch<VerificationDto>(() => `${api.value}/verification`)

const STEPS = [
  { icon: 'i-lucide-credit-card', text: 'Pay the fee once.' },
  { icon: 'i-lucide-id-card', text: 'Send your ID, a photo of you holding it and a link to your business page.' },
  { icon: 'i-lucide-badge-check', text: 'We check them and email you. The badge then shows on your booking page and on every booking.' }
]
const fee = computed(() => verification.value ? formatMoney(verification.value.feeMinor, verification.value.currency) : '')

const { leaving, pay } = useCheckout()
const { pending, error: payError, run } = useAction()
const buy = () => run(() => pay(`${api.value}/verification/checkout`, {}))
const isPaid = () => !!verification.value && verification.value.status !== 'none'
const outcome = useCheckoutOutcome(refresh, isPaid, isPaid)
</script>

<template>
  <AppPanel title="Verified badge" description="Shows customers that a real person stands behind your business.">
    <template v-if="verification?.hasBadge" #actions>
      <UBadge label="Verified" icon="i-lucide-badge-check" color="success" variant="subtle" class="rounded-full" />
    </template>
    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <USkeleton v-else-if="!verification" class="h-40 rounded-xl" />

    <div v-else class="space-y-5">
      <UAlert v-if="outcome === 'pending' && !isPaid()" role="status" color="warning" variant="subtle" icon="i-lucide-hourglass" title="We are confirming your payment" description="This can take a few minutes. You do not need to pay again." />
      <UAlert v-else-if="outcome === 'unpaid' && !isPaid()" role="status" color="warning" variant="subtle" icon="i-lucide-circle-alert" title="Payment not completed" description="Nothing has changed. You can try again below." />
      <UAlert v-else-if="outcome === 'paid' && verification.status === 'details_needed' && !verification.note" role="status" color="success" variant="subtle" icon="i-lucide-circle-check" title="Payment received" description="Now send your details." />

      <template v-if="verification.canSubmit">
        <UAlert v-if="verification.note" color="warning" variant="subtle" icon="i-lucide-message-square-warning" title="We need something more" :description="verification.note" />
        <UAlert v-else-if="verification.status === 'approved'" color="warning" variant="subtle" icon="i-lucide-circle-alert" title="Your badge is hidden" description="Your business name or owner has changed since we checked. Send your details again; you do not pay a second time." />
        <VerificationForm :verification="verification" @updated="verification = $event" />
      </template>

      <AppEmptyState
        v-else-if="verification.status === 'submitted'"
        icon="i-lucide-hourglass"
        title="We are checking your details"
        description="You will get an email with the result. Keep your business name as it is until then."
      />
      <AppEmptyState
        v-else-if="verification.status === 'approved'"
        icon="i-lucide-badge-check"
        :title="`${business?.name} is verified`"
        description="Customers see the badge on your booking page and on their bookings. If you change your business name, it is hidden until we have checked again."
      >
        <UButton :to="`/${business?.slug}`" target="_blank" color="neutral" variant="subtle" icon="i-lucide-external-link" label="View your page" />
      </AppEmptyState>
      <AppEmptyState
        v-else-if="verification.status === 'refused'"
        icon="i-lucide-circle-x"
        title="We could not verify your business"
        :description="verification.note ?? 'Your booking page keeps working without the badge.'"
      />
      <AppEmptyState v-else-if="!verification.available" icon="i-lucide-badge-check" title="Not available yet" description="You will be able to apply for the badge here soon." />

      <template v-else>
        <ol class="space-y-3 text-sm text-toned">
          <li v-for="step in STEPS" :key="step.text" class="flex gap-3">
            <UIcon :name="step.icon" class="mt-0.5 size-5 shrink-0 text-primary" /> {{ step.text }}
          </li>
        </ol>
        <SettingsActionError :error="payError" />
        <UButton v-if="outcome !== 'pending'" :label="`Get verified for ${fee}`" size="lg" class="min-h-11" :loading="pending || leaving" @click="buy" />
        <p class="text-sm text-muted">
          The fee pays for the check, so it is not returned if we cannot verify you. Sending corrections is free. Your photos are deleted once we have decided.
        </p>
      </template>
    </div>
  </AppPanel>
</template>
