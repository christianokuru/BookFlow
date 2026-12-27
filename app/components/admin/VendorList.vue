<script setup lang="ts">
import type { VendorListItemDto } from '#shared/types/api'
import { BUSINESS_CATEGORY_LABELS, type VendorSegment } from '#shared/utils/constants'

defineProps<{ vendors: VendorListItemDto[], segment?: VendorSegment }>()

const change = (vendor: VendorListItemDto) => {
  const { newBookings: now, previousBookings: before } = vendor
  if (now === before) return { icon: 'i-lucide-minus', class: 'text-dimmed', text: 'same as the 30 days before' }
  return now > before
    ? { icon: 'i-lucide-trending-up', class: 'text-success', text: `up from ${before}` }
    : { icon: 'i-lucide-trending-down', class: 'text-error', text: `down from ${before}` }
}
</script>

<template>
  <!-- Sized by its container: the overview shows it in a narrower panel. -->
  <div class="@container">
    <div aria-hidden="true" class="hidden grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_7rem_7.5rem_7.5rem_2.75rem] gap-4 border-b border-default px-5 py-3 text-xs font-medium text-muted @3xl:grid">
      <span>Vendor</span><span>Plan</span><span class="text-end">New bookings<br>30 days</span><span class="text-end">Last booking</span><span class="text-end">Joined</span><span />
    </div>
    <ul class="divide-y divide-default">
      <li v-for="vendor in vendors" :key="vendor.id" class="relative grid grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-3 gap-y-1 px-4 py-3.5 transition-colors hover:bg-elevated/50 sm:px-5 @3xl:grid-cols-[minmax(0,2.4fr)_minmax(0,1.3fr)_7rem_7.5rem_7.5rem_2.75rem] @3xl:gap-x-4">
        <div class="flex min-w-0 items-center gap-3">
          <UAvatar :src="vendor.logoUrl ?? undefined" :alt="vendor.name" size="lg" />
          <div class="min-w-0">
            <div class="flex min-w-0 items-center gap-1.5">
              <NuxtLink :to="`/admin/vendors/${vendor.id}`" class="truncate font-medium text-highlighted outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary">{{ vendor.name }}</NuxtLink>
              <UIcon v-if="vendor.verified" name="i-lucide-badge-check" class="size-4 shrink-0 text-primary" />
              <span v-if="vendor.verified" class="sr-only">Verified</span>
            </div>
            <p class="truncate text-sm text-muted">{{ [BUSINESS_CATEGORY_LABELS[vendor.category], vendor.city].filter(Boolean).join(' · ') }}</p>
            <p class="truncate text-sm text-muted @3xl:hidden">{{ vendor.planName }}<template v-if="vendor.suspended"> · <span class="text-error">Suspended</span></template></p>
          </div>
        </div>
        <div class="hidden min-w-0 text-sm @3xl:block">
          <p class="truncate text-toned">{{ vendor.planName }}</p>
          <p v-if="vendor.suspended" class="text-error">Suspended</p>
          <p v-else-if="vendor.paidUntil" class="truncate text-muted">until {{ adminDay(vendor.paidUntil) }}</p>
          <p v-else-if="vendor.monthLimit" class="truncate text-muted">{{ vendor.monthBookings }} of {{ vendor.monthLimit }} this month</p>
        </div>
        <p class="flex items-center justify-end gap-1.5 text-sm tabular-nums text-toned">
          <span>{{ vendor.newBookings }}<span class="ms-1 text-xs text-muted @3xl:sr-only">new</span></span>
          <UIcon :name="change(vendor).icon" class="size-4" :class="change(vendor).class" /><span class="sr-only">{{ change(vendor).text }}</span>
        </p>
        <p class="hidden text-end text-sm text-muted @3xl:block">{{ vendor.lastBookingAt ? adminDay(vendor.lastBookingAt) : 'None yet' }}</p>
        <p class="hidden text-end text-sm text-muted @3xl:block">{{ adminDay(vendor.createdAt) }}</p>
        <UButton
          v-if="vendorMessage(vendor, segment)"
          :to="vendorMessage(vendor, segment)!" external target="_blank" rel="noopener noreferrer"
          icon="i-lucide-message-circle" color="success" variant="ghost" class="relative z-10 min-h-11 min-w-11 justify-center" :aria-label="`WhatsApp ${vendor.name}`"
        />
        <span v-else />
      </li>
    </ul>
  </div>
</template>
