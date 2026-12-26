<script setup lang="ts">
import type { CustomerListItemDto, Page } from '#shared/types/api'

interface CustomerOption { id: string, name: string, contact?: string }

const { api } = useBusiness()
const selected = defineModel<{ id: string, name: string } | null>({ default: null })
const search = ref('')
const term = useDebounced(search)

const { data, status } = useFetch<Page<CustomerListItemDto>>(() => `${api.value}/customers`, {
  query: computed(() => ({ search: term.value || undefined, pageSize: 20 }))
})
const items = computed<CustomerOption[]>(() => (data.value?.items ?? []).map(c => ({ id: c.id, name: c.name, contact: c.phone ?? c.email ?? '' })))
const model = computed({
  get: () => selected.value ?? undefined,
  set: (value?: CustomerOption) => { selected.value = value ? { id: value.id, name: value.name } : null }
})
</script>

<template>
  <USelectMenu
    v-model="model"
    v-model:search-term="search"
    :aria-label="`Customer: ${selected?.name ?? 'not chosen'}`"
    :items="items"
    label-key="name"
    :loading="status === 'pending'"
    ignore-filter
    icon="i-lucide-user-round"
    placeholder="Find a customer"
    :search-input="{ placeholder: 'Name, phone or email' }"
  >
    <template #item-label="{ item }">
      {{ item.name }} <span class="text-muted">{{ item.contact }}</span>
    </template>
    <template #empty>{{ term ? 'No customers match' : 'No customers yet' }}</template>
  </USelectMenu>
</template>
