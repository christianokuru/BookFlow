<script setup lang="ts">
import type { VendorDetailDto } from '#shared/types/api'
import { BUSINESS_CATEGORY_LABELS } from '#shared/utils/constants'

const id = String(useRoute().params.id)
const { data: vendor, error, refresh } = useFetch<VendorDetailDto>(`/api/admin/businesses/${id}`)
useHead({ title: () => vendor.value?.name ?? 'Vendor' })

const money = (minor: number) => formatMoney(minor, vendor.value!.currency)
const points = computed(() => (vendor.value?.performance.trend ?? []).map(day => ({ label: formatDate(day.date, { day: 'numeric', month: 'short' }), value: day.bookings })))
const noShowRate = computed(() => {
  const { completed, noShows } = vendor.value!.allTime
  return completed + noShows ? `${Math.round(noShows / (completed + noShows) * 100)}%` : 'None yet'
})
const VERIFICATION = { none: 'Not asked for', details_needed: 'Paid, details not sent', submitted: 'Waiting for you', approved: 'Approved', refused: 'Refused' }
const facts = computed(() => {
  const v = vendor.value!
  return [
    { label: 'Owner', value: v.owner ? `${v.owner.name}, ${v.owner.email}` : 'None' },
    { label: 'Phone', value: v.phone ?? 'Not given' },
    { label: 'Business email', value: v.email },
    { label: 'Joined', value: adminDay(v.createdAt) },
    { label: 'Last signed in', value: v.lastSeenAt ? adminDay(v.lastSeenAt) : 'Signed out' },
    { label: 'Team', value: v.teamMembers === 1 ? 'Just the owner' : `${v.teamMembers} people` },
    { label: 'Online booking', value: v.bookingEnabled ? 'On' : 'Paused by the vendor' },
    { label: 'Verified badge', value: v.verificationStatus === 'approved' && !v.verified ? 'Approved, but hidden' : VERIFICATION[v.verificationStatus] }
  ]
})
</script>

<template>
  <div>
    <SettingsBackLink to="/admin/vendors" label="Vendors" />
    <AppPanel v-if="error"><AppErrorState :message="toApiError(error).message" @retry="refresh()" /></AppPanel>
    <div v-else-if="!vendor"><USkeleton class="h-20 rounded-2xl" /><USkeleton class="mt-4 h-72 rounded-2xl" /></div>
    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center gap-4">
        <UAvatar :src="vendor.logoUrl ?? undefined" :alt="vendor.name" size="3xl" />
        <div class="min-w-0 flex-1 basis-60">
          <h1 class="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight break-words text-highlighted">
            {{ vendor.name }}
            <UBadge v-if="vendor.verified" label="Verified" icon="i-lucide-badge-check" variant="subtle" class="rounded-full" />
            <UBadge v-if="vendor.suspended" label="Suspended" color="error" variant="subtle" class="rounded-full" />
          </h1>
          <p class="text-sm text-muted">{{ [BUSINESS_CATEGORY_LABELS[vendor.category], vendor.city, vendor.planName].filter(Boolean).join(' · ') }}</p>
        </div>
        <div class="flex flex-wrap gap-2">
          <UButton v-if="!vendor.suspended" :to="`/${vendor.slug}`" target="_blank" label="Booking page" icon="i-lucide-external-link" color="neutral" variant="subtle" />
          <UButton v-if="vendorMessage(vendor)" :to="vendorMessage(vendor)!" external target="_blank" rel="noopener noreferrer" label="WhatsApp" icon="i-lucide-message-circle" color="success" variant="subtle" />
          <UButton v-if="vendor.verificationStatus === 'submitted'" to="/admin/verifications" label="Review ID" icon="i-lucide-badge-check" />
        </div>
      </div>
      <UAlert v-if="vendor.suspended" color="error" variant="subtle" icon="i-lucide-octagon-alert" :title="`Suspended on ${adminDay(vendor.suspendedAt!)}`" :description="vendor.suspendedReason!" />
      <AdminVendorActions :vendor="vendor" @updated="vendor = $event" />

      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <AppStatCard label="New bookings" icon="i-lucide-calendar-check" accent="primary" :value="vendor.newBookings" :trend="growth(vendor.newBookings, vendor.previousBookings)" :hint="`last 30 days · ${vendor.allTime.bookings} in all`" />
        <AppStatCard label="Their sales" icon="i-lucide-banknote" :value="money(vendor.performance.totals.revenueMinor)" :trend="growth(vendor.performance.totals.revenueMinor, vendor.performance.totals.previousRevenueMinor)" :hint="`last 30 days · ${money(vendor.allTime.salesMinor)} in all`" />
        <AppStatCard label="Customers" icon="i-lucide-users" :value="vendor.allTime.customers" :hint="`${vendor.allTime.upcoming} upcoming bookings`" />
        <AppStatCard label="Paid to BookFlow" icon="i-lucide-wallet" :value="formatMoney(vendor.allTime.paidToUsMinor)" hint="in all, without test payments" />
      </div>

      <div class="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div class="min-w-0 space-y-4">
          <AppPanel title="Appointments per day" description="By the date of the appointment, last 30 days">
            <ChartArea :points="points" title="Appointments per day, last 30 days" />
          </AppPanel>
          <AppPanel title="Most booked services" description="Last 30 days">
            <AppEmptyState v-if="!vendor.performance.popularServices.length" icon="i-lucide-tag" title="No bookings in this period" />
            <ul v-else class="divide-y divide-default">
              <li v-for="service in vendor.performance.popularServices" :key="service.serviceId" class="flex justify-between gap-4 py-2.5 text-sm">
                <span class="min-w-0 truncate text-toned">{{ service.name }}</span><span class="shrink-0 tabular-nums text-muted">{{ service.bookings }} · {{ money(service.revenueMinor) }}</span>
              </li>
            </ul>
          </AppPanel>
          <AppPanel title="Payments to BookFlow">
            <AppEmptyState v-if="!vendor.payments.length" icon="i-lucide-wallet" title="No payments yet" />
            <AdminPaymentList v-else :payments="vendor.payments" hide-vendor class="-mx-5 -mb-5 border-t border-default" />
          </AppPanel>
        </div>
        <div class="min-w-0 space-y-4">
          <AppPanel title="Plan" :description="vendor.paidUntil ? `${vendor.planName}. Last paid period ends ${adminDay(vendor.paidUntil)}.` : vendor.planName">
            <div class="space-y-4">
              <BillingUsageMeter label="Bookings this month" :used="vendor.subscription.usage.bookingsThisMonth" :limit="vendor.subscription.plan.maxBookingsPerMonth" />
              <BillingUsageMeter label="Services" :used="vendor.subscription.usage.services" :limit="vendor.subscription.plan.maxServices" />
              <BillingUsageMeter label="Staff calendars" :used="vendor.subscription.usage.staff" :limit="vendor.subscription.plan.maxStaff" />
            </div>
          </AppPanel>
          <AppPanel title="Reliability" description="All time">
            <dl class="grid grid-cols-3 gap-3 text-sm">
              <div><dt class="text-muted">Completed</dt><dd class="font-medium text-highlighted">{{ vendor.allTime.completed }}</dd></div>
              <div><dt class="text-muted">Cancelled</dt><dd class="font-medium text-highlighted">{{ vendor.allTime.cancelled }}</dd></div>
              <div><dt class="text-muted">No-shows</dt><dd class="font-medium text-highlighted">{{ noShowRate }}</dd></div>
            </dl>
          </AppPanel>
          <AppPanel title="Details">
            <dl class="space-y-3 text-sm">
              <div v-for="fact in facts" :key="fact.label"><dt class="text-muted">{{ fact.label }}</dt><dd class="break-words text-highlighted">{{ fact.value }}</dd></div>
            </dl>
          </AppPanel>
          <AdminVendorHistory :vendor="vendor" @updated="vendor = $event" />
        </div>
      </div>
    </div>
  </div>
</template>
