<script setup lang="ts">
import type { z } from 'zod'
import type { PaymentDetailDto } from '#shared/types/api'
import { recordPaymentInput } from '#shared/schemas/payment'
import { MANUAL_PAYMENT_METHODS } from '#shared/utils/constants'
import { useAction } from '~/composables/useAction'
import { todayIn, zonedToInstant } from '~/utils/zoned'
import { PAYMENT_METHOD_LABELS } from './labels'

const props = defineProps<{ payment: PaymentDetailDto, kind: 'payment' | 'refund' }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ recorded: [payment: PaymentDetailDto], uncertain: [] }>()

const { api, business } = useBusiness()
const timezone = computed(() => business.value!.timezone)
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()

const METHODS = MANUAL_PAYMENT_METHODS.map(value => ({ value, label: PAYMENT_METHOD_LABELS[value] }))
const isRefund = computed(() => props.kind === 'refund')
const netPaid = computed(() => props.payment.paidMinor - props.payment.refundedMinor)

const state = reactive<Partial<z.input<typeof recordPaymentInput>>>({})
const receivedOn = ref('')

watch(open, (isOpen) => {
  if (!isOpen) {
    // The failed attempt may still have been saved, so the page behind has to be checked.
    if (error.value) emit('uncertain')
    return
  }
  clearError()
  // One key per opened dialog: retrying after a dropped connection cannot record the money twice.
  Object.assign(state, { amountMinor: undefined, method: 'bank_transfer', reference: '', note: '', idempotencyKey: crypto.randomUUID() })
  receivedOn.value = todayIn(timezone.value)
}, { immediate: true })

const quickFills = computed(() => {
  const { currency, depositMinor, outstandingMinor } = props.payment
  const fills = isRefund.value
    ? [{ label: 'Full amount', amount: netPaid.value }]
    : [{ label: 'Deposit', amount: Math.min(depositMinor - netPaid.value, outstandingMinor) }, { label: 'Outstanding', amount: outstandingMinor }]
  return fills.filter(fill => fill.amount > 0).map(fill => ({ ...fill, text: `${fill.label} · ${formatMoney(fill.amount, currency)}` }))
})

function checkLimit(values: { amountMinor?: number }) {
  const max = isRefund.value ? netPaid.value : props.payment.outstandingMinor
  if ((values.amountMinor ?? 0) <= max) return []
  return [{ name: 'amountMinor', message: `The most you can record is ${formatMoney(max, props.payment.currency)}.` }]
}

async function save(input: z.output<typeof recordPaymentInput>) {
  // Today's entries keep the exact time; for an earlier day only the date is known.
  const occurredAt = receivedOn.value === todayIn(timezone.value) ? undefined : zonedToInstant(receivedOn.value, '12:00', timezone.value)
  await run(async () => {
    const path = isRefund.value ? 'refunds' : 'transactions'
    const updated = await $fetch<PaymentDetailDto>(`${api.value}/payments/${props.payment.id}/${path}`, { method: 'POST', body: { ...input, occurredAt } })
    emit('recorded', updated)
    open.value = false
  }, { success: isRefund.value ? 'Refund recorded' : 'Payment recorded', form: form.value })
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="isRefund ? 'Record a refund' : 'Record a payment'"
    :description="isRefund
      ? 'Log money you have already returned to the customer. BookFlow does not send it for you.'
      : 'Log money you have already received, for example in cash or by transfer. BookFlow does not charge the customer.'"
    :dismissible="!pending"
    :close="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="record-form" ref="form" :schema="recordPaymentInput" :state="state" :validate="checkLimit" class="space-y-5" @submit="save($event.data)">
        <SettingsActionError :error="error" />
        <p v-if="error?.code === 'NETWORK'" class="text-sm text-muted">Trying again is safe: the same entry is never recorded twice.</p>
        <UFormField :label="isRefund ? 'Amount returned' : 'Amount received'" name="amountMinor" required>
          <PaymentsMoneyInput v-model="state.amountMinor" :currency="payment.currency" />
          <div v-if="quickFills.length" class="mt-2 flex flex-wrap gap-2">
            <UButton v-for="fill in quickFills" :key="fill.label" size="sm" color="neutral" variant="outline" class="rounded-full" :label="fill.text" @click="() => { state.amountMinor = fill.amount }" />
          </div>
        </UFormField>
        <div class="grid gap-5 sm:grid-cols-2">
          <UFormField label="Method" name="method" required>
            <USelect v-model="state.method" :items="METHODS" />
          </UFormField>
          <UFormField :label="isRefund ? 'Date returned' : 'Date received'" name="occurredAt" required>
            <UInput v-model="receivedOn" type="date" :max="todayIn(timezone)" required class="dark:[color-scheme:dark]" />
          </UFormField>
        </div>
        <UFormField label="Reference" name="reference" hint="Optional" help="Such as a bank transfer or POS reference.">
          <UInput v-model.nullable="state.reference" autocomplete="off" />
        </UFormField>
        <UFormField label="Note" name="note" hint="Optional">
          <UTextarea v-model.nullable="state.note" :rows="2" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="record-form" :label="isRefund ? 'Record refund' : 'Record payment'" :loading="pending" />
    </template>
  </UModal>
</template>
