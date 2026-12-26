<script setup lang="ts">
/** Time of day as minutes from midnight, in quarter hours. */
const props = defineProps<{ label: string, invalid?: boolean }>()
const value = defineModel<number>({ required: true })

const QUARTERS = Array.from({ length: 97 }, (_, i) => i * 15)
</script>

<template>
  <SettingsNumberSelect v-model="value" :options="QUARTERS" :format="minutesToTime" :aria-label="props.label" :color="invalid ? 'error' : undefined" :highlight="invalid" class="w-24 tabular-nums" />
</template>
