<script setup lang="ts">
import type { PaymentTransactionDto } from '#shared/types/api'
import { PAYMENT_METHOD_LABELS } from './labels'

defineProps<{ transactions: PaymentTransactionDto[], currency: string }>()
const { business } = useBusiness()

const details = (entry: PaymentTransactionDto) => [
  entry.provider === 'manual' ? PAYMENT_METHOD_LABELS[entry.method] : `Paid online, ${PAYMENT_METHOD_LABELS[entry.method].toLowerCase()}`,
  entry.reference && `Ref ${entry.reference}`,
  entry.recordedByName && `Recorded by ${entry.recordedByName}`
].filter(Boolean).join(' · ')
</script>

<template>
  <AppPanel title="Ledger" description="Entries are permanent. Correct a mistake by recording a refund.">
    <AppEmptyState v-if="!transactions.length" icon="i-lucide-receipt-text" title="Nothing recorded yet" />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="entry in transactions" :key="entry.id" class="flex items-start gap-3 px-5 py-4">
        <span class="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg border border-default bg-elevated/60">
          <UIcon :name="entry.kind === 'refund' ? 'i-lucide-arrow-up-right' : 'i-lucide-arrow-down-left'" class="size-4" :class="entry.kind === 'refund' ? 'text-info' : 'text-success'" />
        </span>
        <div class="min-w-0 flex-1">
          <p class="flex flex-wrap items-center gap-2 font-medium text-highlighted">
            {{ entry.kind === 'refund' ? 'Refund given' : 'Payment received' }}
            <UBadge v-if="entry.status !== 'succeeded'" :label="entry.status === 'pending' ? 'Pending' : 'Failed'" :color="entry.status === 'pending' ? 'warning' : 'error'" variant="subtle" size="sm" />
          </p>
          <p class="text-sm break-words text-muted">{{ details(entry) }}</p>
          <p v-if="entry.note" class="mt-1 text-sm break-words text-toned">{{ entry.note }}</p>
        </div>
        <div class="shrink-0 text-end">
          <p class="font-medium tabular-nums text-highlighted">{{ entry.kind === 'refund' ? '−' : '' }}{{ formatMoney(entry.amountMinor, currency) }}</p>
          <p class="text-xs text-muted">{{ formatInZone(entry.occurredAt, business!.timezone, { day: 'numeric', month: 'short', year: 'numeric' }) }}</p>
        </div>
      </li>
    </ul>
  </AppPanel>
</template>
