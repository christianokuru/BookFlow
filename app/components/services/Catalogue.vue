<script setup lang="ts">
import type { ServiceDto } from '#shared/types/api'
import { useAction } from '~/composables/useAction'

const { api, business, can } = useBusiness()
const editable = can('services:write')
const currency = computed(() => business.value?.currency ?? 'NGN')
const { data: services, status, error, refresh } = useFetch<ServiceDto[]>(() => `${api.value}/services`)

const editorOpen = ref(false)
const editing = ref<ServiceDto | null>(null)
function openEditor(service: ServiceDto | null) {
  editing.value = service
  editorOpen.value = true
}
function onSaved(saved: ServiceDto) {
  const list = services.value ?? []
  services.value = list.some(s => s.id === saved.id) ? list.map(s => s.id === saved.id ? saved : s) : [...list, saved]
}

const { run: runToggle } = useAction({ toast: true })
const toggle = (service: ServiceDto, isActive: boolean) => runToggle(async () => {
  onSaved(await $fetch<ServiceDto>(`${api.value}/services/${service.id}`, { method: 'PATCH', body: { isActive } }))
}, { success: isActive ? `${service.name} is open for booking` : `${service.name} is hidden` })

const removing = ref<ServiceDto | null>(null)
const removeOpen = computed({ get: () => !!removing.value, set: (isOpen) => { if (!isOpen) removing.value = null } })
const { pending: removePending, run: runRemove } = useAction({ toast: true })
async function remove() {
  const target = removing.value
  if (!target) return
  const done = await runRemove(() => $fetch<unknown>(`${api.value}/services/${target.id}`, { method: 'DELETE' }), { success: 'Service deleted' })
  if (!done) return
  services.value = services.value?.filter(s => s.id !== target.id)
  removing.value = null
}

const announcement = ref('')
const { run: runOrder } = useAction({ toast: true })
let savingOrder = false

async function move(index: number, direction: -1 | 1) {
  const list = [...services.value ?? []]
  const [moved] = list.splice(index, 1)
  if (!moved) return
  const position = index + direction
  list.splice(position, 0, moved)
  services.value = list
  announcement.value = `${moved.name} moved to position ${position + 1} of ${list.length}`

  // Moving the row drops focus; put it back so repeated presses keep working from the keyboard.
  await nextTick()
  const preferred = direction === -1 ? 'up' : 'down'
  const buttons = [preferred, preferred === 'up' ? 'down' : 'up'].map(way => document.querySelector<HTMLButtonElement>(`[data-move="${way}-${moved.id}"]`))
  buttons.find(button => button && !button.disabled)?.focus()

  await saveOrder()
}

/** Quick successive moves are folded into one follow-up request, so the last order always wins. */
async function saveOrder() {
  if (savingOrder) return
  savingOrder = true
  let saved: string
  do {
    const ids = (services.value ?? []).map(s => s.id)
    saved = ids.join()
    if (!await runOrder(() => $fetch<unknown>(`${api.value}/services/order`, { method: 'PUT', body: { ids } }))) {
      await refresh()
      break
    }
  } while (saved !== services.value?.map(s => s.id).join())
  savingOrder = false
}
</script>

<template>
  <div>
    <AppPageHeader title="Services" description="What customers can book, in the order they see it.">
      <UButton v-if="editable" icon="i-lucide-plus" label="New service" @click="openEditor(null)" />
    </AppPageHeader>

    <div class="glass overflow-hidden">
      <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
      <SettingsListSkeleton v-else-if="!services && status !== 'success'" :rows="4" />
      <AppEmptyState v-else-if="!services?.length" icon="i-lucide-tag" title="No services yet" description="Add at least one service so customers have something to book.">
        <UButton v-if="editable" icon="i-lucide-plus" label="Add your first service" @click="openEditor(null)" />
      </AppEmptyState>
      <ul v-else class="divide-y divide-default">
        <ServicesRow
          v-for="(service, index) in services"
          :key="service.id"
          :service="service"
          :currency="currency"
          :editable="editable"
          :is-first="index === 0"
          :is-last="index === services.length - 1"
          @edit="openEditor(service)"
          @remove="removing = service"
          @move="move(index, $event)"
          @toggle="toggle(service, $event)"
        />
      </ul>
    </div>
    <p class="sr-only" aria-live="polite">{{ announcement }}</p>

    <template v-if="editable">
      <ServicesEditor v-model:open="editorOpen" :service="editing" @saved="onSaved" />
      <AppConfirmModal
        v-model:open="removeOpen"
        :title="`Delete ${removing?.name ?? 'service'}?`"
        description="It disappears from your booking page. Existing bookings are kept. To pause it instead, turn it off."
        confirm-label="Delete service"
        color="error"
        :loading="removePending"
        @confirm="remove"
      />
    </template>
  </div>
</template>
