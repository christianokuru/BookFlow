<script setup lang="ts">
import type { BookingListItemDto } from '#shared/types/api'

defineProps<{ bookings: BookingListItemDto[], timezone: string, loading?: boolean, emptyTitle: string, emptyDescription?: string }>()
</script>

<template>
  <div v-if="loading" class="space-y-2" aria-label="Loading bookings">
    <USkeleton v-for="i in 3" :key="i" class="h-[5.25rem] rounded-md" />
  </div>
  <AppEmptyState v-else-if="!bookings.length" icon="i-lucide-calendar" :title="emptyTitle" :description="emptyDescription">
    <slot name="empty" />
  </AppEmptyState>
  <ul v-else class="space-y-2">
    <li v-for="booking in bookings" :key="booking.id">
      <BookingAgendaItem :booking="booking" :timezone="timezone" />
    </li>
  </ul>
</template>
