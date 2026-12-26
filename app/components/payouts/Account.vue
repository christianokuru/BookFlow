<script setup lang="ts">
import type { PayoutAccountDto } from '#shared/types/api'
import { MAX_ONLINE_FEE_PERCENT } from '#shared/utils/payments'
import { useAction } from '~/composables/useAction'

const { api, business, can } = useBusiness()
const canEdit = can('payouts:write')
const { data: payout, error, refresh } = useFetch<PayoutAccountDto>(() => `${api.value}/payout-account`)

const editing = ref(false)
const removing = ref(false)
const { pending, error: removeError, run, clearError } = useAction()
watch(removing, clearError)

const remove = () => run(async () => {
  payout.value = await $fetch<PayoutAccountDto>(`${api.value}/payout-account`, { method: 'DELETE' })
  removing.value = false
}, { success: 'Online payments switched off' })

const fee = computed(() => payout.value?.onlineFeeMinor
  ? `BookFlow keeps ${formatMoney(payout.value.onlineFeeMinor)} of each online payment, never more than ${MAX_ONLINE_FEE_PERCENT}% of it.`
  : 'BookFlow takes nothing from your online payments on this plan.')
</script>

<template>
  <div class="space-y-6">
    <AppPanel title="Online payments" description="Customers pay deposits and balances by card or transfer. The money goes to your bank account.">
      <template v-if="payout?.account" #actions>
        <UBadge label="On" color="success" variant="subtle" class="rounded-full" />
      </template>
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <USkeleton v-else-if="!payout" class="h-28 rounded-xl" />

      <AppEmptyState
        v-else-if="payout.unavailable"
        icon="i-lucide-credit-card"
        title="Not available yet"
        :description="payout.unavailable === 'currency'
          ? `Online payments work for businesses that charge in naira. Yours charges in ${business?.currency}.`
          : 'Online payments have not been switched on for BookFlow yet. Customers pay you directly and you record it under Payments.'"
      />

      <div v-else-if="payout.account" class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-default bg-elevated/40 p-4">
          <div class="flex min-w-0 items-center gap-3">
            <span class="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10"><UIcon name="i-lucide-landmark" class="size-5 text-primary" /></span>
            <div class="min-w-0">
              <p class="font-medium break-words text-highlighted">{{ payout.account.accountName }}</p>
              <p class="text-sm text-muted">{{ payout.account.bankName }} · ends in {{ payout.account.accountLast4 }}</p>
            </div>
          </div>
          <div v-if="canEdit" class="flex gap-2">
            <UButton label="Change" color="neutral" variant="subtle" @click="() => { editing = true }" />
            <UButton label="Switch off" color="error" variant="ghost" @click="() => { removing = true }" />
          </div>
        </div>
      </div>

      <AppEmptyState
        v-else
        icon="i-lucide-landmark"
        title="Take deposits as customers book"
        description="Connect the bank account your money should go to. Customers can then pay as soon as they book."
      >
        <UButton v-if="canEdit" label="Connect bank account" icon="i-lucide-plus" @click="() => { editing = true }" />
        <p v-else class="text-sm text-muted">Only the owner can connect an account.</p>
      </AppEmptyState>
    </AppPanel>

    <AppPanel v-if="payout && !payout.unavailable" title="How it works">
      <ul class="space-y-3 text-sm text-toned">
        <li class="flex gap-2.5"><UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" /> Payments run through Paystack, which also charges its own fee per payment.</li>
        <li class="flex gap-2.5"><UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" /> <span>{{ fee }} <NuxtLink v-if="payout.onlineFeeMinor && can('billing:read')" to="/dashboard/billing" class="text-primary underline underline-offset-2">Pay less on a higher plan</NuxtLink></span></li>
        <li class="flex gap-2.5"><UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" /> With automatic confirmation on, a booking is confirmed the moment its deposit arrives.</li>
        <li class="flex gap-2.5"><UIcon name="i-lucide-check" class="mt-0.5 size-4 shrink-0 text-primary" /> You refund customers yourself, then record it under Payments.</li>
      </ul>
    </AppPanel>

    <PayoutsEditor v-if="canEdit" v-model:open="editing" @saved="payout = $event" />
    <AppConfirmModal
      v-model:open="removing"
      title="Switch off online payments?"
      description="Customers will pay you directly again. Payments already made still reach your account."
      confirm-label="Switch off"
      color="error"
      :loading="pending"
      @confirm="remove"
    >
      <SettingsActionError v-if="removeError" :error="removeError" />
    </AppConfirmModal>
  </div>
</template>
