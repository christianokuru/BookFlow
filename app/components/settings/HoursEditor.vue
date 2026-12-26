<script setup lang="ts">
import type { DayScheduleDto } from '#shared/types/api'
import { WEEKDAYS } from '#shared/utils/constants'
import { useAction } from '~/composables/useAction'
import { findProblems, toEditorDays, toSchedule, type EditorDay } from '~/utils/weekly-hours'

const { api, can } = useBusiness()
const editable = can('schedule:write')
const { data: schedule, error: loadError, refresh } = useFetch<DayScheduleDto[]>(() => `${api.value}/schedule`)

const days = ref<EditorDay[]>([])
const { pending, error, run, clearError } = useAction()
function reset() {
  days.value = toEditorDays(schedule.value ?? [])
  clearError()
}
watch(schedule, reset, { immediate: true })

const dirty = computed(() => !!schedule.value && JSON.stringify(toSchedule(days.value)) !== JSON.stringify(toSchedule(toEditorDays(schedule.value))))
const problems = computed(() => findProblems(days.value))
const hasProblems = computed(() => Object.keys(problems.value).length > 0)
const isAlwaysClosed = computed(() => days.value.every(day => !day.open))

function copy(source: EditorDay, target: 'all' | 'open') {
  days.value = days.value.map(day => target === 'open' && !day.open
    ? day
    : { ...source, weekday: day.weekday, open: true, breaks: source.breaks.map(b => ({ ...b })) })
}

async function save() {
  if (hasProblems.value) return
  await run(async () => {
    schedule.value = await $fetch<DayScheduleDto[]>(`${api.value}/schedule`, { method: 'PUT', body: { days: toSchedule(days.value) } })
  }, { success: 'Working hours saved' })
}

const describe = (weekday: number) => {
  const day = schedule.value?.find(d => d.weekday === weekday)
  if (!day) return 'Closed'
  const breaks = day.breaks.map(b => `${minutesToTime(b.startsAt)}–${minutesToTime(b.endsAt)}`)
  return `${minutesToTime(day.opensAt)}–${minutesToTime(day.closesAt)}${breaks.length ? `, break ${breaks.join(', ')}` : ''}`
}
</script>

<template>
  <AppPanel v-if="loadError">
    <AppErrorState :message="toApiError(loadError).message" @retry="refresh()" />
  </AppPanel>
  <AppPanel v-else-if="!editable" title="Working hours">
    <dl class="divide-y divide-default">
      <div v-for="weekday in WEEKDAYS" :key="weekday.value" class="flex justify-between gap-4 py-3 text-sm">
        <dt class="text-toned">{{ weekday.label }}</dt>
        <dd class="text-end tabular-nums text-muted">{{ describe(weekday.value) }}</dd>
      </div>
    </dl>
  </AppPanel>
  <form v-else class="space-y-6" @submit.prevent="save">
    <SettingsActionError :error="error" />
    <AppPanel title="Working hours" description="When customers can book, every week. For a single date, use Time off.">
      <SettingsListSkeleton v-if="!schedule" :rows="7" class="-mx-5" />
      <template v-else>
        <UAlert v-if="isAlwaysClosed" class="mb-4" color="warning" variant="subtle" icon="i-lucide-triangle-alert" title="You are closed every day" description="Customers will not find any free times." />
        <ul class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
          <SettingsHoursDay v-for="(day, index) in days" :key="day.weekday" v-model:day="days[index]!" :problem="problems[day.weekday]" @copy="copy(days[index]!, $event)" />
        </ul>
      </template>
    </AppPanel>
    <SettingsSaveBar :dirty="dirty" :saving="pending" @discard="reset" />
    <SettingsUnsavedGuard :dirty="dirty" />
  </form>
</template>
