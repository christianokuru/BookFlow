<script setup lang="ts">
import type { ApiErrorData } from '#shared/types/api'

/** Inline failure of a form or dialog. Plan limits link to billing for people who can see it. */
const props = defineProps<{ error: ApiErrorData | null }>()
const { can } = useBusiness()

const isPlanLimit = computed(() => props.error?.code === 'PLAN_LIMIT_REACHED')
const actions = computed(() => isPlanLimit.value && can('billing:read')
  ? [{ label: 'See plans', to: '/dashboard/billing', color: 'warning' as const, variant: 'solid' as const }]
  : undefined)
</script>

<template>
  <UAlert
    v-if="error"
    role="alert"
    variant="subtle"
    :color="isPlanLimit ? 'warning' : 'error'"
    :icon="isPlanLimit ? 'i-lucide-gauge' : 'i-lucide-circle-alert'"
    :title="isPlanLimit ? 'Plan limit reached' : error.message"
    :description="isPlanLimit ? error.message : undefined"
    :actions="actions"
  />
</template>
