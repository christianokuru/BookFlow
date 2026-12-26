<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Services' })
</script>

<template>
  <SettingsAccessGate permission="services:read" title="Services">
    <ServicesCatalogue />
  </SettingsAccessGate>
</template>
