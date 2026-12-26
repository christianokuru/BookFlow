<script setup lang="ts">
import type { BookingStatus } from '#shared/utils/constants'

const props = defineProps<{ status: BookingStatus }>()
const meta = computed(() => BOOKING_STATUS_META[props.status])
</script>

<template>
  <UBadge :color="meta.color" :icon="meta.icon" :label="meta.label" variant="subtle" class="shrink-0 rounded-full" :class="STATUS_TEXT[meta.color]" />
</template>
