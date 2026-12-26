<script setup lang="ts">
import type { Permission } from '#shared/utils/permissions'

/** Renders its content, and therefore calls the API, only when the current role may read it. */
defineProps<{ permission: Permission, title: string }>()
const { business, can } = useBusiness()
</script>

<template>
  <slot v-if="can(permission)" />
  <div v-else>
    <AppPageHeader :title="title" />
    <AppPanel>
      <AppEmptyState
        icon="i-lucide-lock"
        title="You do not have access to this page"
        :description="`Your role at ${business?.name} does not include it. Ask the business owner if you need access.`"
      >
        <UButton to="/dashboard" color="neutral" variant="subtle" label="Back to overview" />
      </AppEmptyState>
    </AppPanel>
  </div>
</template>
