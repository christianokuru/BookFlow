<script setup lang="ts">
import type { StaffDto } from '#shared/types/api'

/** Staff picker; null means no preference. */
const props = withDefaults(defineProps<{ anyLabel?: string, activeOnly?: boolean }>(), { anyLabel: 'Anyone available', activeOnly: true })
const model = defineModel<string | null>({ default: null })

const ANY = 'any'
const { api } = useBusiness()
const { data, status } = useFetch<StaffDto[]>(() => `${api.value}/staff`)
const items = computed(() => [
  { label: props.anyLabel, value: ANY },
  ...(data.value ?? []).filter(s => s.isActive || !props.activeOnly || s.id === model.value).map(s => ({ label: s.name, value: s.id }))
])
const value = computed({
  get: () => model.value ?? ANY,
  set: (next: string) => { model.value = next === ANY ? null : next }
})
</script>

<template>
  <USelect v-model="value" :items="items" :loading="status === 'pending'" icon="i-lucide-user-round" />
</template>
