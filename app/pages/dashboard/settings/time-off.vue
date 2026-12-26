<script setup lang="ts">
useHead({ title: 'Time off' })
</script>

<template>
  <SettingsAccessGate permission="schedule:read" title="Time off">
    <div class="space-y-6">
      <SettingsExceptionsPanel />
      <SettingsBlockedPanel />
    </div>
  </SettingsAccessGate>
</template>
