<script setup lang="ts">
import { can } from '#shared/utils/permissions'

definePageMeta({
  // Staff can only read the schedule, so that is their first section.
  middleware: () => {
    const { business } = useBusiness()
    if (!can(business.value?.role, 'business:update')) return navigateTo('/dashboard/settings/hours', { replace: true })
  }
})
useHead({ title: 'Business profile' })
</script>

<template>
  <SettingsAccessGate permission="business:update" title="Business profile">
    <SettingsProfileForm />
  </SettingsAccessGate>
</template>
