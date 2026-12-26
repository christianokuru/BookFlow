<script setup lang="ts" generic="T extends string">
/** Quiet segmented control for switching a view or filter in place. */
defineProps<{ items: { label: string, value: T }[] }>()
const model = defineModel<T>({ required: true })
</script>

<template>
  <UTabs
    v-model="model"
    :items="items"
    :content="false"
    color="neutral"
    :ui="{
      list: 'bg-elevated/60 border border-default',
      indicator: 'bg-accented shadow-none',
      trigger: 'max-sm:min-h-10 text-muted data-[state=active]:text-highlighted'
    }"
  />
</template>
