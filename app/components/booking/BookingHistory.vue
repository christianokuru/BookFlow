<script setup lang="ts">
import type { BookingHistoryDto } from '#shared/types/api'

const props = defineProps<{ history: BookingHistoryDto[], timezone: string, customerName: string }>()

const when = (iso: string) => `${formatDay(iso, props.timezone)} at ${formatTime(iso, props.timezone)}`
const actor = (entry: BookingHistoryDto) =>
  entry.actor === 'customer' ? props.customerName : entry.actor === 'system' ? 'BookFlow' : entry.actorName ?? 'A former team member'

const entries = computed(() => [...props.history].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((entry) => {
  if (entry.event === 'created') return { ...entry, icon: 'i-lucide-calendar-plus', title: 'Booking created' }
  if (entry.event === 'rescheduled') {
    return { ...entry, icon: 'i-lucide-calendar-clock', title: entry.newStartsAt ? `Moved to ${when(entry.newStartsAt)}` : 'Rescheduled' }
  }
  const { label, icon } = BOOKING_STATUS_META[entry.toStatus]
  return { ...entry, icon, title: `Marked as ${label.toLowerCase()}` }
}))
</script>

<template>
  <ol class="relative space-y-5 before:absolute before:inset-y-2 before:start-3.5 before:w-px before:bg-(--ui-border)">
    <li v-for="entry in entries" :key="entry.id" class="relative flex gap-3">
      <span class="grid size-7 shrink-0 place-items-center rounded-full border border-default bg-elevated">
        <UIcon :name="entry.icon" class="size-3.5 text-toned" />
      </span>
      <div class="min-w-0 pt-0.5 text-sm">
        <p class="font-medium text-highlighted">{{ entry.title }}</p>
        <p v-if="entry.event === 'rescheduled' && entry.previousStartsAt" class="text-muted">Was {{ when(entry.previousStartsAt) }}</p>
        <p v-if="entry.note" class="mt-1 break-words text-toned">“{{ entry.note }}”</p>
        <p class="mt-0.5 text-xs text-muted">{{ actor(entry) }}, {{ when(entry.createdAt) }}</p>
      </div>
    </li>
  </ol>
</template>
