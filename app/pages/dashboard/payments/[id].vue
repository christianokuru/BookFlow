<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Payment' })
const id = String(useRoute().params.id)
</script>

<template>
  <SettingsAccessGate permission="payments:read" title="Payment">
    <PaymentsDetail :payment-id="id" />
  </SettingsAccessGate>
</template>
