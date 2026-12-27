<script setup lang="ts">
useHead({ title: 'Verified badge' })
</script>

<template>
  <SettingsAccessGate permission="verification:manage" title="Verified badge">
    <VerificationPanel />
  </SettingsAccessGate>
</template>
