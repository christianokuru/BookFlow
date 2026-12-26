<script setup lang="ts">
const props = defineProps<{ total: number, pageSize: number }>()
const page = defineModel<number>('page', { required: true })

const first = computed(() => (page.value - 1) * props.pageSize + 1)
const last = computed(() => Math.min(props.total, page.value * props.pageSize))
</script>

<template>
  <nav v-if="total > pageSize" aria-label="Pages" class="mt-4 flex flex-wrap items-center justify-between gap-3">
    <p class="text-sm text-muted">{{ first }}–{{ last }} of {{ total }}</p>
    <UPagination v-model:page="page" :total="total" :items-per-page="pageSize" :sibling-count="1" />
  </nav>
</template>
