<script setup lang="ts">
import type { StaffDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const { api, can } = useBusiness()
const editable = can('staff:write')
const { data: staff, error, refresh } = useFetch<StaffDto[]>(() => `${api.value}/staff`)

const editorOpen = ref(false)
const editing = ref<StaffDto | null>(null)
function openEditor(person: StaffDto | null) {
  editing.value = person
  editorOpen.value = true
}
function onSaved(saved: StaffDto) {
  const list = staff.value ?? []
  staff.value = list.some(s => s.id === saved.id) ? list.map(s => s.id === saved.id ? saved : s) : [...list, saved]
}

const removing = ref<StaffDto | null>(null)
const removeOpen = computed({ get: () => !!removing.value, set: (isOpen) => { if (!isOpen) removing.value = null } })
const { pending, error: removeError, run, clearError } = useAction()
watch(removing, clearError)
async function remove() {
  const target = removing.value
  if (!target) return
  const done = await run(() => $fetch<unknown>(`${api.value}/staff/${target.id}`, { method: 'DELETE' }), { success: 'Calendar deleted' })
  if (!done) return
  staff.value = staff.value?.filter(s => s.id !== target.id)
  removing.value = null
}
</script>

<template>
  <AppPanel title="Staff calendars" description="The people customers book with. Each one has their own calendar and does not need a login.">
    <template v-if="editable" #actions>
      <UButton icon="i-lucide-plus" color="neutral" variant="subtle" label="Add calendar" @click="openEditor(null)" />
    </template>

    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!staff" :rows="2" class="-mx-5" />
    <AppEmptyState v-else-if="!staff.length" icon="i-lucide-calendar-off" title="No calendars" description="Add one so customers can book." />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="person in staff" :key="person.id" class="flex items-center gap-3 px-5 py-3.5">
        <UAvatar :alt="person.name" size="lg" :class="{ 'opacity-60': !person.isActive }" />
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium text-highlighted">{{ person.name }}</p>
          <p class="truncate text-sm text-muted">{{ person.title ?? 'No title' }}</p>
        </div>
        <UBadge :label="person.isActive ? 'Active' : 'Paused'" :color="person.isActive ? 'success' : 'neutral'" variant="subtle" class="rounded-full" />
        <div v-if="editable" class="flex">
          <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Edit ${person.name}`" @click="openEditor(person)" />
          <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Delete ${person.name}`" @click="() => { removing = person }" />
        </div>
      </li>
    </ul>

    <template v-if="editable">
      <TeamCalendarEditor v-model:open="editorOpen" :staff="editing" @saved="onSaved" />
      <AppConfirmModal
        v-model:open="removeOpen"
        :title="`Delete ${removing?.name ?? 'calendar'}?`"
        description="Only calendars without bookings can be deleted. Pause the calendar instead to keep its history."
        confirm-label="Delete calendar"
        color="error"
        :loading="pending"
        @confirm="remove"
      >
        <SettingsActionError v-if="removeError" :error="removeError" />
      </AppConfirmModal>
    </template>
  </AppPanel>
</template>
