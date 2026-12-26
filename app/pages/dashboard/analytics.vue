<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Analytics' })
</script>

<template>
  <SettingsAccessGate permission="analytics:read" title="Analytics">
    <AnalyticsReport />
  </SettingsAccessGate>
</template>
