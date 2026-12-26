<script setup lang="ts">
import type { PlanDto, SubscriptionDto } from '#shared/types/api'

const props = defineProps<{ invoices: SubscriptionDto['invoices'], plans: PlanDto[] }>()
const { business } = useBusiness()

const planName = (id: string) => props.plans.find(plan => plan.id === id)?.name ?? id
const day = (iso: string) => formatInZone(iso, business.value!.timezone, { day: 'numeric', month: 'short', year: 'numeric' })
</script>

<template>
  <AppPanel title="Billing history" description="Subscription payments you have made to BookFlow.">
    <AppEmptyState v-if="!invoices.length" icon="i-lucide-receipt-text" title="No subscription payments yet" />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="invoice in invoices" :key="invoice.id" class="flex items-center justify-between gap-4 px-5 py-3.5">
        <div class="min-w-0">
          <p class="font-medium text-highlighted">{{ planName(invoice.planId) }} plan</p>
          <p class="truncate text-sm text-muted">{{ day(invoice.periodStart) }} – {{ day(invoice.periodEnd) }}<template v-if="invoice.reference"> · Ref {{ invoice.reference }}</template></p>
        </div>
        <div class="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-4">
          <span class="font-medium tabular-nums text-highlighted">{{ formatMoney(invoice.amountMinor, invoice.currency) }}</span>
          <UBadge :label="invoice.status === 'paid' ? 'Paid' : 'Void'" :color="invoice.status === 'paid' ? 'success' : 'neutral'" variant="subtle" class="rounded-full" />
        </div>
      </li>
    </ul>
  </AppPanel>
</template>
