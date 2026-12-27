<script setup lang="ts">
import type { AdminPaymentDto } from '#shared/types/api'

const props = defineProps<{ payments: AdminPaymentDto[], hideVendor?: boolean, unfinished?: boolean }>()
const SOURCES = { paystack: 'Paystack', flutterwave: 'Flutterwave', manual: 'By hand', transfer: 'Bank transfer' }

const reminder = ({ vendor, ...payment }: AdminPaymentDto) => props.unfinished
  ? whatsappChatUrl(vendor.phone, vendor.timezone, `Hello, this is BookFlow. You started paying for the ${paymentTitle(payment)} for ${vendor.name} but it did not go through. Can we help?`)
  : null
</script>

<template>
  <ul class="divide-y divide-default">
    <li v-for="payment in payments" :key="payment.id" class="flex items-center justify-between gap-4 px-5 py-3.5">
      <div class="min-w-0">
        <p class="truncate font-medium text-highlighted">
          <NuxtLink v-if="!hideVendor" :to="`/admin/vendors/${payment.vendor.id}`" class="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-primary">{{ payment.vendor.name }}</NuxtLink>
          <template v-else>{{ paymentTitle(payment) }}</template>
        </p>
        <p class="truncate text-sm text-muted"><template v-if="!hideVendor">{{ paymentTitle(payment) }} · </template>{{ adminDay(payment.at) }} · {{ SOURCES[payment.source] }}</p>
        <p v-if="payment.reference" class="truncate text-xs text-dimmed">Ref {{ payment.reference }}</p>
      </div>
      <div class="flex shrink-0 items-center gap-3">
        <UBadge v-if="payment.isTest" label="Test" color="warning" variant="subtle" class="rounded-full" />
        <span class="font-medium tabular-nums" :class="unfinished ? 'text-muted' : 'text-highlighted'">{{ formatMoney(payment.amountMinor, payment.currency) }}</span>
        <UButton v-if="reminder(payment)" :to="reminder(payment)!" external target="_blank" rel="noopener noreferrer" icon="i-lucide-message-circle" color="success" variant="ghost" class="min-h-11 min-w-11 justify-center" :aria-label="`WhatsApp ${payment.vendor.name}`" />
      </div>
    </li>
  </ul>
</template>
