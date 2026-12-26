<script setup lang="ts">
import type { BlockedPeriodDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const { api, business, can } = useBusiness()
const editable = can('schedule:write')
const { data: periods, error, refresh } = useFetch<BlockedPeriodDto[]>(() => `${api.value}/blocked-periods`)

const editorOpen = ref(false)
function onSaved(saved: BlockedPeriodDto) {
  periods.value = [...periods.value ?? [], saved].sort((a, b) => a.startsAt.localeCompare(b.startsAt))
}

const { pending, run } = useAction({ toast: true })
const remove = (target: BlockedPeriodDto) => run(async () => {
  await $fetch<unknown>(`${api.value}/blocked-periods/${target.id}`, { method: 'DELETE' })
  periods.value = periods.value?.filter(p => p.id !== target.id)
}, { success: 'Time is open for booking again' })

const span = ({ startsAt, endsAt }: BlockedPeriodDto) => {
  const zone = business.value!.timezone
  const day = (iso: string) => formatInZone(iso, zone, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  const time = (iso: string) => formatInZone(iso, zone, { hour: '2-digit', minute: '2-digit' })
  return day(startsAt) === day(endsAt)
    ? `${day(startsAt)}, ${time(startsAt)}–${time(endsAt)}`
    : `${day(startsAt)}, ${time(startsAt)} – ${day(endsAt)}, ${time(endsAt)}`
}
</script>

<template>
  <AppPanel title="Blocked time" description="Leave, training or anything else that takes one person or everyone away.">
    <template v-if="editable" #actions>
      <UButton icon="i-lucide-plus" color="neutral" variant="subtle" label="Block time" @click="() => { editorOpen = true }" />
    </template>
    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!periods" :rows="2" class="-mx-5" />
    <AppEmptyState v-else-if="!periods.length" icon="i-lucide-calendar-x" title="No blocked time ahead" />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="period in periods" :key="period.id" class="flex items-center gap-3 px-5 py-3.5">
        <UIcon :name="period.staffId ? 'i-lucide-user' : 'i-lucide-users'" class="size-5 shrink-0 text-muted" />
        <div class="min-w-0 flex-1">
          <p class="font-medium text-highlighted">{{ span(period) }}</p>
          <p class="text-sm break-words text-muted">{{ [period.staffName ?? 'Everyone', period.reason].filter(Boolean).join(' · ') }}</p>
        </div>
        <UButton v-if="editable" icon="i-lucide-trash-2" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :disabled="pending" :aria-label="`Unblock ${span(period)}`" @click="() => { remove(period) }" />
      </li>
    </ul>
    <SettingsBlockedEditor v-if="editable" v-model:open="editorOpen" @saved="onSaved" />
  </AppPanel>
</template>
