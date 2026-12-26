<script setup lang="ts">
/** Shows and accepts major units (naira); the model stays in minor units (kobo). */
defineProps<{ currency: string }>()
const minor = defineModel<number>()

const major = computed({
  get: () => minor.value === undefined ? undefined : toMajor(minor.value),
  set: (value) => { minor.value = value == null || Number.isNaN(value) ? undefined : toMinor(value) }
})
</script>

<template>
  <UInputNumber
    v-model="major"
    :min="0"
    :step="100"
    :step-snapping="false"
    :format-options="{ style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 }"
    disable-wheel-change
    :ui="{ base: 'ps-3 pe-3 text-start tabular-nums', increment: 'hidden', decrement: 'hidden' }"
  />
</template>
