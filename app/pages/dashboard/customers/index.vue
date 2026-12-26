<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Customers' })
</script>

<template>
  <SettingsAccessGate permission="customers:read" title="Customers">
    <CustomersDirectory />
  </SettingsAccessGate>
</template>
