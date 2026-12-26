<script setup lang="ts">
import type { PublicBookingDto } from '#shared/types/api'

const props = defineProps<{ booking: PublicBookingDto }>()

// Calendars sync to other companies, so the private booking link is deliberately left out.
const event = computed<CalendarEvent>(() => {
  const { business, reference, serviceName, staffName, startsAt, endsAt, status } = props.booking
  return {
    uid: `${reference}@bookflow`,
    title: `${serviceName} at ${business.name}${status === 'pending' ? ' (awaiting confirmation)' : ''}`,
    description: [`Reference: ${reference}`, `With: ${staffName}`, business.phone && `Phone: ${business.phone}`].filter(Boolean).join('\n'),
    location: joinAddress(business),
    startsAt,
    endsAt
  }
})

function downloadIcs() {
  const url = URL.createObjectURL(new Blob([buildIcs(event.value)], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${props.booking.reference}.ics`
  link.click()
  // Safari reads the file after the click handler has returned.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
</script>

<template>
  <div class="grid gap-2 sm:grid-cols-2">
    <UButton
      :to="googleCalendarUrl(event)"
      target="_blank"
      rel="noopener noreferrer"
      label="Google Calendar"
      icon="i-lucide-calendar-plus"
      color="neutral"
      variant="subtle"
      class="min-h-11 justify-center"
    />
    <UButton label="Apple or Outlook" icon="i-lucide-download" color="neutral" variant="subtle" class="min-h-11 justify-center" @click="downloadIcs" />
  </div>
</template>
