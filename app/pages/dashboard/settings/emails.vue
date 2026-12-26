<script setup lang="ts">
useHead({ title: 'Email log' })
</script>

<template>
  <SettingsAccessGate permission="notifications:read" title="Email log">
    <SettingsEmailLog />
  </SettingsAccessGate>
</template>
