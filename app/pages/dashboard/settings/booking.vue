<script setup lang="ts">
useHead({ title: 'Booking page' })
</script>

<template>
  <SettingsAccessGate permission="business:update" title="Booking page">
    <SettingsBookingForm />
  </SettingsAccessGate>
</template>
