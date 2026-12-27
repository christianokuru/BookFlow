<script setup lang="ts">
import type { Page, VendorListItemDto } from '#shared/types/api'
import { VENDOR_SEGMENTS } from '#shared/utils/constants'
import { useListQuery } from '~/composables/useListQuery'

useHead({ title: 'Vendors' })
const PAGE_SIZE = 20
const SEGMENTS = VENDOR_SEGMENTS.map(value => ({ value, label: SEGMENT_META[value].label, icon: SEGMENT_META[value].icon }))
const SORTS = [
  { label: 'Newest', value: 'newest' }, { label: 'Most bookings', value: 'bookings' },
  { label: 'Latest booking', value: 'activity' }, { label: 'Name', value: 'name' }
]

const { page, filters, search, setFilter } = useListQuery(['search', 'segment', 'sort'])
const segment = computed(() => VENDOR_SEGMENTS.find(value => value === filters.value.segment) ?? 'all')
const sort = computed(() => SORTS.find(({ value }) => value === filters.value.sort)?.value ?? 'newest')
const { data, status, error, refresh } = useFetch<Page<VendorListItemDto>>('/api/admin/businesses', {
  query: computed(() => ({ page: page.value, pageSize: PAGE_SIZE, segment: segment.value, sort: sort.value, search: filters.value.search }))
})
</script>

<template>
  <div>
    <AppPageHeader title="Vendors" :description="SEGMENT_META[segment].description" />
    <div class="mb-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <UInput v-model="search" type="search" icon="i-lucide-search" placeholder="Search name, link, owner, email or phone" aria-label="Search vendors" maxlength="100" class="sm:w-80" />
      <USelect :model-value="segment" :items="SEGMENTS" :icon="SEGMENT_META[segment].icon" aria-label="Group" class="sm:w-52" @update:model-value="setFilter('segment', $event === 'all' ? undefined : $event)" />
      <USelect :model-value="sort" :items="SORTS" icon="i-lucide-arrow-up-down" aria-label="Sort vendors" class="sm:w-44" @update:model-value="setFilter('sort', $event === 'newest' ? undefined : $event)" />
    </div>
    <div class="glass overflow-hidden" :aria-busy="status === 'pending'">
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <SettingsListSkeleton v-else-if="!data" />
      <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-store" :title="filters.search ? 'No matching vendors' : 'Nobody here right now'" :description="filters.search ? `Nothing matches “${filters.search}”.` : SEGMENT_META[segment].description" />
      <AdminVendorList v-else :vendors="data.items" :segment="segment" class="transition-opacity" :class="{ 'opacity-60': status === 'pending' }" />
    </div>
    <SettingsPager v-if="data" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />
  </div>
</template>
