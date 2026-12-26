<script setup lang="ts">
useHead({ title: 'Working hours' })
</script>

<template>
  <SettingsAccessGate permission="schedule:read" title="Working hours">
    <SettingsHoursEditor />
  </SettingsAccessGate>
</template>
