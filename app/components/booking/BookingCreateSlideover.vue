<script setup lang="ts">
import type { BookingDetailDto } from '#shared/types/api'

const open = defineModel<boolean>('open', { default: false })
const saving = ref(false)
const route = useRoute()

watch(() => route.path, () => { open.value = false })

async function onCreated(booking: BookingDetailDto) {
  open.value = false
  await navigateTo(`/dashboard/bookings/${booking.id}`)
}
</script>

<template>
  <USlideover
    v-model:open="open"
    title="New booking"
    description="For walk-ins, calls and messages."
    :dismissible="!saving"
    :ui="{ content: 'max-w-2xl', footer: 'justify-end pb-[calc(1rem+env(safe-area-inset-bottom))]' }"
  >
    <template #body>
      <BookingCreateForm v-model:saving="saving" @created="onCreated" />
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="saving" @click="() => { open = false }" />
      <UButton type="submit" form="new-booking" label="Create booking" :loading="saving" />
    </template>
  </USlideover>
</template>
