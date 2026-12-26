<script setup lang="ts">
import type { BookingListItemDto, DayScheduleDto, Page, PayoutAccountDto, ServiceDto } from '#shared/types/api'

/** Guides a new business to its first booking, then disappears for good. */
const { api, business } = useBusiness()

const { data } = useAsyncData(() => `setup:${business.value?.businessId}`, async () => {
  const [services, schedule, bookings, payout] = await Promise.all([
    $fetch<ServiceDto[]>(`${api.value}/services`),
    $fetch<DayScheduleDto[]>(`${api.value}/schedule`),
    $fetch<Page<BookingListItemDto>>(`${api.value}/bookings`, { query: { pageSize: 1 } }),
    $fetch<PayoutAccountDto>(`${api.value}/payout-account`)
  ])
  return { hasService: services.some(s => s.isActive), openDays: schedule.length, hasBooking: bookings.total > 0, payout }
})

const steps = computed(() => {
  if (!data.value) return []
  const { hasService, openDays, hasBooking, payout } = data.value
  return [
    { done: hasService, title: 'Add a service', text: 'Set its name, price and duration.', to: '/dashboard/services', action: hasService ? 'Review' : 'Add service' },
    {
      done: openDays > 0,
      title: 'Set your opening hours',
      text: openDays ? `Open ${openDays} ${openDays === 1 ? 'day' : 'days'} a week. Adjust them any time.` : 'Customers can only book while you are open.',
      to: '/dashboard/settings/hours',
      action: openDays ? 'Review' : 'Set hours'
    },
    ...(payout.unavailable
      ? []
      : [{ done: !!payout.account, title: 'Take deposits online', text: 'Connect your bank account so customers pay as they book.', to: '/dashboard/settings/payments', action: payout.account ? 'Review' : 'Connect' }]),
    { done: hasBooking, title: 'Get your first booking', text: 'Share your booking page with customers.', to: null, action: undefined }
  ]
})
const visible = computed(() => steps.value.some(step => !step.done))
</script>

<template>
  <AppPanel v-if="visible && business" title="Get ready for bookings" :description="`${steps.filter(s => s.done).length} of ${steps.length} done`" accent="primary" class="mb-4">
    <ol class="grid gap-3 sm:grid-cols-2" :class="steps.length === 4 ? '2xl:grid-cols-4' : 'xl:grid-cols-3'">
      <li v-for="step in steps" :key="step.title" class="flex min-w-0 flex-col rounded-md border border-default bg-elevated/40 p-4">
        <div class="flex items-start gap-3">
          <UIcon :name="step.done ? 'i-lucide-circle-check' : 'i-lucide-circle-dashed'" class="mt-0.5 size-5 shrink-0" :class="step.done ? 'text-success' : 'text-dimmed'" />
          <div class="min-w-0">
            <p class="font-medium text-highlighted">{{ step.title }}<span class="sr-only">{{ step.done ? ' (done)' : ' (to do)' }}</span></p>
            <p class="mt-0.5 text-sm text-muted">{{ step.text }}</p>
          </div>
        </div>
        <UButton v-if="step.to" :to="step.to" :label="step.action" :color="step.done ? 'neutral' : 'primary'" :variant="step.done ? 'subtle' : 'solid'" class="mt-4 self-start" />
        <AppShareLink v-else class="mt-4" :slug="business.slug" :name="business.name" />
      </li>
    </ol>
  </AppPanel>
</template>
