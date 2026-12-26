<script setup lang="ts">
import type { ExceptionDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'
import { formatLocalDate } from '~/utils/zoned'

const { api, can } = useBusiness()
const editable = can('schedule:write')
const { data: exceptions, error, refresh } = useFetch<ExceptionDto[]>(() => `${api.value}/exceptions`)

const editorOpen = ref(false)
const editing = ref<ExceptionDto | null>(null)
function openEditor(exception: ExceptionDto | null) {
  editing.value = exception
  editorOpen.value = true
}
function onSaved(saved: ExceptionDto) {
  exceptions.value = [...(exceptions.value ?? []).filter(e => e.date !== saved.date), saved].sort((a, b) => a.date.localeCompare(b.date))
}

const { pending, run } = useAction({ toast: true })
const remove = (target: ExceptionDto) => run(async () => {
  await $fetch<unknown>(`${api.value}/exceptions/${target.id}`, { method: 'DELETE' })
  exceptions.value = exceptions.value?.filter(e => e.id !== target.id)
}, { success: `${formatLocalDate(target.date)} is back to weekly hours` })

const describe = (exception: ExceptionDto) => [
  exception.kind === 'closed' ? 'Closed' : `Open ${minutesToTime(exception.opensAt!)}–${minutesToTime(exception.closesAt!)}`,
  exception.reason
].filter(Boolean).join(' · ')
</script>

<template>
  <AppPanel title="Holidays and special hours" description="Dates that differ from your weekly hours, for the whole business.">
    <template v-if="editable" #actions>
      <UButton icon="i-lucide-plus" color="neutral" variant="subtle" label="Add date" @click="openEditor(null)" />
    </template>
    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!exceptions" :rows="2" class="-mx-5" />
    <AppEmptyState v-else-if="!exceptions.length" icon="i-lucide-calendar-heart" title="No upcoming dates" description="Your weekly hours apply every week." />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="exception in exceptions" :key="exception.id" class="flex items-center gap-3 px-5 py-3.5">
        <UIcon :name="exception.kind === 'closed' ? 'i-lucide-moon' : 'i-lucide-clock'" class="size-5 shrink-0" :class="exception.kind === 'closed' ? 'text-muted' : 'text-secondary'" />
        <div class="min-w-0 flex-1">
          <p class="font-medium text-highlighted">{{ formatLocalDate(exception.date) }}</p>
          <p class="text-sm break-words text-muted">{{ describe(exception) }}</p>
        </div>
        <div v-if="editable" class="flex shrink-0">
          <UButton icon="i-lucide-pencil" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Edit ${formatLocalDate(exception.date)}`" @click="openEditor(exception)" />
          <UButton icon="i-lucide-trash-2" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :disabled="pending" :aria-label="`Remove ${formatLocalDate(exception.date)}`" @click="() => { remove(exception) }" />
        </div>
      </li>
    </ul>
    <SettingsExceptionEditor v-if="editable" v-model:open="editorOpen" :exception="editing" @saved="onSaved" />
  </AppPanel>
</template>
