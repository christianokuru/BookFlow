<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Customer' })
const id = String(useRoute().params.id)
</script>

<template>
  <SettingsAccessGate permission="customers:read" title="Customer">
    <CustomersProfile :customer-id="id" />
  </SettingsAccessGate>
</template>
