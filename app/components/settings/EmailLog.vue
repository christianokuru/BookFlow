<script setup lang="ts">
import type { NotificationDto, Page } from '#shared/types/api'
import type { EmailStatus, EmailTemplate } from '#shared/utils/constants'

const PAGE_SIZE = 20
const TEMPLATE_LABELS: Record<EmailTemplate, string> = {
  verify_email: 'Email verification',
  reset_password: 'Password reset',
  member_invitation: 'Team invitation',
  booking_pending: 'Booking received',
  booking_confirmed: 'Booking confirmed',
  booking_cancelled: 'Booking cancelled',
  booking_rescheduled: 'Booking rescheduled',
  booking_reminder: 'Appointment reminder',
  owner_new_booking: 'New booking alert',
  owner_booking_cancelled: 'Cancellation alert',
  owner_booking_rescheduled: 'Reschedule alert',
  owner_payment_received: 'Online payment alert',
  owner_payout_changed: 'Payout account alert',
  owner_verification: 'Verification result',
  operator_verification: 'Verification request',
  owner_account_notice: 'Message from BookFlow',
  owner_plan_ending: 'Your plan is ending'
}
const STATUS_META: Record<EmailStatus, { label: string, color: 'neutral' | 'info' | 'success' | 'error' }> = {
  queued: { label: 'Queued', color: 'neutral' },
  sending: { label: 'Sending', color: 'info' },
  sent: { label: 'Sent', color: 'info' },
  delivered: { label: 'Delivered', color: 'success' },
  bounced: { label: 'Bounced', color: 'error' },
  complained: { label: 'Marked as spam', color: 'error' },
  failed: { label: 'Failed', color: 'error' },
  skipped: { label: 'Not sent', color: 'neutral' }
}

const { api, business } = useBusiness()
const page = ref(1)
const { data, status, error, refresh } = useFetch<Page<NotificationDto>>(() => `${api.value}/notifications`, { query: { page, pageSize: PAGE_SIZE } })
const when = (iso: string) => formatInZone(iso, business.value!.timezone, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
</script>

<template>
  <AppPanel title="Email log" description="Emails BookFlow has sent for your business, newest first.">
    <template #actions>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" aria-label="Refresh" :loading="status === 'pending'" @click="refresh()" />
    </template>
    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!data" class="-mx-5" />
    <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-mail" title="No emails yet" description="Confirmations, reminders and alerts are listed here once bookings come in." />
    <template v-else>
      <ul class="-mx-5 divide-y divide-default border-y border-default">
        <li v-for="email in data.items" :key="email.id" class="flex items-start justify-between gap-4 px-5 py-3.5">
          <div class="min-w-0">
            <p class="font-medium text-highlighted">{{ TEMPLATE_LABELS[email.template] }}</p>
            <p class="truncate text-sm text-muted">{{ email.recipient }}</p>
            <p v-if="email.lastError" class="mt-1 text-sm break-words text-error">{{ email.lastError }}</p>
            <NuxtLink v-if="email.bookingId" :to="`/dashboard/bookings/${email.bookingId}`" class="mt-1 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline">View booking</NuxtLink>
          </div>
          <div class="flex shrink-0 flex-col items-end gap-1">
            <UBadge :label="STATUS_META[email.status].label" :color="STATUS_META[email.status].color" variant="subtle" class="rounded-full" />
            <span class="text-xs text-muted">{{ when(email.sentAt ?? email.createdAt) }}</span>
          </div>
        </li>
      </ul>
      <SettingsPager v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />
    </template>
  </AppPanel>
</template>
