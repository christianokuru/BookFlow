<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Billing' })
</script>

<template>
  <SettingsAccessGate permission="billing:read" title="Billing">
    <BillingOverview />
  </SettingsAccessGate>
</template>
