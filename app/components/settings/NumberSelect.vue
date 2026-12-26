<script setup lang="ts">
/** A short list of sensible numbers that still shows a stored value outside the list. */
const props = defineProps<{ options: readonly number[], format: (value: number) => string }>()
const value = defineModel<number>({ required: true })

const items = computed(() => [...new Set([...props.options, value.value])]
  .sort((a, b) => a - b)
  .map(option => ({ value: option, label: props.format(option) })))
</script>

<template>
  <USelect v-model="value" :items="items" />
</template>
