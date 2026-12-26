<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { WEEKDAYS } from '#shared/utils/constants'
import { suggestBreak, type EditorDay } from '~/utils/weekly-hours'

const props = defineProps<{ problem?: string }>()
const day = defineModel<EditorDay>('day', { required: true })
const emit = defineEmits<{ copy: [target: 'all' | 'open'] }>()

const MAX_BREAKS = 6
const label = computed(() => WEEKDAYS[day.value.weekday - 1]!.label)
const patch = (changes: Partial<EditorDay>) => { day.value = { ...day.value, ...changes } }
const patchBreak = (index: number, changes: Partial<EditorDay['breaks'][number]>) =>
  patch({ breaks: day.value.breaks.map((b, i) => i === index ? { ...b, ...changes } : b) })

const nextBreak = computed(() => day.value.breaks.length < MAX_BREAKS ? suggestBreak(day.value) : null)
const copyMenu: DropdownMenuItem[] = [
  { label: 'Copy to all days', icon: 'i-lucide-copy', onSelect: () => emit('copy', 'all') },
  { label: 'Copy to open days only', icon: 'i-lucide-copy-check', onSelect: () => emit('copy', 'open') }
]
</script>

<template>
  <li class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-3 px-5 py-4 sm:grid-cols-[10rem_minmax(0,1fr)_auto]">
    <div class="flex min-h-9 items-center self-start max-sm:min-h-11">
      <USwitch :model-value="day.open" :label="label" @update:model-value="patch({ open: $event })" />
    </div>
    <template v-if="day.open">
      <div class="order-last col-span-2 space-y-3 sm:order-none sm:col-span-1">
        <div class="flex items-center gap-2">
          <SettingsTimeSelect :model-value="day.opensAt" :label="`${label} opens at`" :invalid="!!props.problem" @update:model-value="patch({ opensAt: $event })" />
          <span class="text-sm text-muted">to</span>
          <SettingsTimeSelect :model-value="day.closesAt" :label="`${label} closes at`" :invalid="!!props.problem" @update:model-value="patch({ closesAt: $event })" />
        </div>
        <div v-for="(pause, index) in day.breaks" :key="index" class="flex flex-wrap items-center gap-2">
          <span class="w-full text-xs text-muted sm:w-auto">Break</span>
          <SettingsTimeSelect :model-value="pause.startsAt" :label="`${label} break ${index + 1} starts at`" @update:model-value="patchBreak(index, { startsAt: $event })" />
          <span class="text-sm text-muted">to</span>
          <SettingsTimeSelect :model-value="pause.endsAt" :label="`${label} break ${index + 1} ends at`" @update:model-value="patchBreak(index, { endsAt: $event })" />
          <UButton icon="i-lucide-x" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Remove ${label} break ${index + 1}`" @click="patch({ breaks: day.breaks.filter((_, i) => i !== index) })" />
        </div>
        <p v-if="problem" role="alert" class="text-sm text-error">{{ problem }}</p>
      </div>
      <div class="flex items-start gap-1">
        <UButton v-if="nextBreak" icon="i-lucide-plus" color="neutral" variant="ghost" label="Break" :aria-label="`Add a break on ${label}`" @click="patch({ breaks: [...day.breaks, nextBreak] })" />
        <UDropdownMenu :items="copyMenu" :content="{ align: 'end' }">
          <UButton icon="i-lucide-copy" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Copy ${label} hours`" />
        </UDropdownMenu>
      </div>
    </template>
    <p v-else class="flex min-h-9 items-center text-sm text-muted">Closed</p>
  </li>
</template>
