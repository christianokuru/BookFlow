<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Payments' })
</script>

<template>
  <SettingsAccessGate permission="payments:read" title="Payments">
    <PaymentsDirectory />
  </SettingsAccessGate>
</template>
