<script setup lang="ts">
definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Team' })
const { can } = useBusiness()
</script>

<template>
  <SettingsAccessGate permission="staff:read" title="Team">
    <AppPageHeader title="Team" description="Who customers book with, and who can sign in here." />
    <div class="grid items-start gap-6" :class="{ 'xl:grid-cols-2': can('members:read') }">
      <TeamCalendars />
      <TeamMembers v-if="can('members:read')" />
    </div>
  </SettingsAccessGate>
</template>
