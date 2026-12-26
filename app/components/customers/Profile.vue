<script setup lang="ts">
import type { CustomerDetailDto, CustomerNoteDto } from '#shared/types/api'

const props = defineProps<{ customerId: string }>()
const { api, business, can } = useBusiness()
const { openNewBooking } = useNewBooking()
const { data: customer, error, refresh } = useFetch<CustomerDetailDto>(() => `${api.value}/customers/${props.customerId}`)

const editorOpen = ref(false)
const notes = computed({
  get: () => customer.value?.notes ?? [],
  set: (value: CustomerNoteDto[]) => { if (customer.value) customer.value = { ...customer.value, notes: value } }
})
const day = (iso: string) => formatInZone(iso, business.value!.timezone, { day: 'numeric', month: 'short', year: 'numeric' })

const stats = computed(() => {
  const c = customer.value
  if (!c) return []
  return [
    { label: 'Bookings', value: c.totalBookings, icon: 'i-lucide-calendar-days', hint: c.nextBookingAt ? `Next on ${day(c.nextBookingAt)}` : 'Nothing upcoming' },
    { label: 'Completed', value: c.completedBookings, icon: 'i-lucide-circle-check', hint: c.lastBookingAt ? `Last on ${day(c.lastBookingAt)}` : undefined },
    { label: 'No-shows', value: c.noShows, icon: 'i-lucide-user-x', hint: c.cancelledBookings ? `${c.cancelledBookings} cancelled` : 'None cancelled' },
    ...c.totalPaidMinor === null ? [] : [{ label: 'Total paid', value: formatMoney(c.totalPaidMinor, business.value!.currency), icon: 'i-lucide-wallet', hint: 'After refunds' }]
  ]
})
</script>

<template>
  <div>
    <SettingsBackLink to="/dashboard/customers" label="Customers" />

    <AppPanel v-if="error">
      <AppEmptyState v-if="error.statusCode === 404" icon="i-lucide-user-x" title="Customer not found" description="They may belong to another business." />
      <AppErrorState v-else :message="toApiError(error).message" @retry="refresh()" />
    </AppPanel>
    <div v-else-if="!customer" class="space-y-6" role="status" aria-label="Loading">
      <USkeleton class="h-16 w-72" />
      <div class="grid grid-cols-2 gap-3 lg:grid-cols-4"><USkeleton v-for="n in 4" :key="n" class="h-28 rounded-2xl" /></div>
      <USkeleton class="h-72 rounded-2xl" />
    </div>

    <template v-else>
      <header class="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div class="flex min-w-0 items-center gap-4">
          <UAvatar :alt="customer.name" size="3xl" />
          <div class="min-w-0">
            <h1 class="truncate text-2xl font-semibold tracking-tight text-highlighted">{{ customer.name }}</h1>
            <p class="text-sm break-words text-muted">{{ [customer.phone, customer.email].filter(Boolean).join(' · ') }}</p>
            <p class="text-xs text-dimmed">Customer since {{ day(customer.createdAt) }}</p>
          </div>
        </div>
        <div class="flex flex-wrap gap-2">
          <CustomersContactActions :name="customer.name" :phone="customer.phone" :email="customer.email" />
          <UButton v-if="can('customers:write')" icon="i-lucide-pencil" color="neutral" variant="subtle" label="Edit" @click="() => { editorOpen = true }" />
          <UButton v-if="can('bookings:write')" icon="i-lucide-calendar-plus" label="New booking" @click="openNewBooking({ customer: { id: customer.id, name: customer.name } })" />
        </div>
      </header>

      <div class="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <AppStatCard v-for="stat in stats" :key="stat.label" v-bind="stat" />
      </div>

      <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <CustomersBookingHistory :customer-id="customerId" />
        <CustomersNotes v-model:notes="notes" :customer-id="customerId" />
      </div>

      <CustomersEditor v-if="can('customers:write')" v-model:open="editorOpen" :customer="customer" @saved="customer = $event" />
    </template>
  </div>
</template>
