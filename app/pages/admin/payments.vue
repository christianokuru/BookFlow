<script setup lang="ts">
import type { AdminPaymentDto, Page } from '#shared/types/api'
import { useListQuery } from '~/composables/useListQuery'

useHead({ title: 'Payments' })
const PAGE_SIZE = 20
const { page, filters, setFilter } = useListQuery(['status'])
const view = computed({
  get: () => filters.value.status === 'unfinished' ? 'unfinished' : 'paid',
  set: value => void setFilter('status', value === 'paid' ? undefined : value)
})
const { data, status, error, refresh } = useFetch<Page<AdminPaymentDto>>('/api/admin/payments', {
  query: computed(() => ({ page: page.value, pageSize: PAGE_SIZE, status: view.value }))
})
</script>

<template>
  <div class="max-w-4xl">
    <AppPageHeader title="Payments" :description="view === 'paid' ? 'What vendors have paid to BookFlow.' : 'Vendors who opened the payment page in the last 30 days but did not pay. A short message can bring them back.'">
      <AppSegmented v-model="view" :items="[{ label: 'Received', value: 'paid' }, { label: 'Not finished', value: 'unfinished' }]" />
    </AppPageHeader>
    <div class="glass overflow-hidden" :aria-busy="status === 'pending'">
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <SettingsListSkeleton v-else-if="!data" />
      <AppEmptyState v-else-if="!data.items.length" icon="i-lucide-wallet" :title="view === 'paid' ? 'No payments yet' : 'Nothing left unfinished'" />
      <AdminPaymentList v-else :payments="data.items" :unfinished="view === 'unfinished'" class="transition-opacity" :class="{ 'opacity-60': status === 'pending' }" />
    </div>
    <SettingsPager v-if="data" v-model:page="page" :total="data.total" :page-size="PAGE_SIZE" />
  </div>
</template>
