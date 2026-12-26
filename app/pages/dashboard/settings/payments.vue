<script setup lang="ts">
useHead({ title: 'Online payments' })
</script>

<template>
  <SettingsAccessGate permission="payouts:read" title="Online payments">
    <PayoutsAccount />
  </SettingsAccessGate>
</template>
