<script setup lang="ts">
import type { z } from 'zod'
import type { ServiceDto } from '#shared/types/api'
import { BOOKING_PAYMENTS } from '#shared/utils/features'
import { serviceInput } from '#shared/schemas/service'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ service: ServiceDto | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [service: ServiceDto] }>()

const { api, business } = useBusiness()
const currency = computed(() => business.value?.currency ?? 'NGN')
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()

type State = Partial<z.input<typeof serviceInput>>
const blank = (): State => ({ name: '', description: '', priceMinor: undefined, depositMinor: 0, durationMinutes: 60, bufferMinutes: 0, imageAssetId: null, isActive: true })
const state = reactive<State>(blank())
const imageUrl = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  const { service } = props
  imageUrl.value = service?.imageUrl ?? null
  Object.assign(state, blank(), service && {
    name: service.name,
    description: service.description ?? '',
    priceMinor: service.priceMinor,
    depositMinor: service.depositMinor,
    durationMinutes: service.durationMinutes,
    bufferMinutes: service.bufferMinutes,
    imageAssetId: service.imageAssetId,
    isActive: service.isActive
  })
}, { immediate: true })

async function uploadImage(image: Blob) {
  const media = await $fetch<{ id: string, url: string }>(`${api.value}/media`, { method: 'POST', body: image, headers: { 'Content-Type': image.type } })
  state.imageAssetId = media.id
  imageUrl.value = media.url
}
async function removeImage() {
  state.imageAssetId = null
  imageUrl.value = null
}

async function save(body: z.output<typeof serviceInput>) {
  await run(async () => {
    const saved = props.service
      ? await $fetch<ServiceDto>(`${api.value}/services/${props.service.id}`, { method: 'PATCH', body })
      : await $fetch<ServiceDto>(`${api.value}/services`, { method: 'POST', body })
    emit('saved', saved)
    open.value = false
  }, { success: props.service ? 'Service updated' : 'Service added', form: form.value })
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="service ? 'Edit service' : 'New service'"
    description="Customers see the name, description, price and duration on your booking page."
    :dismissible="!pending"
    :ui="{ footer: 'justify-end' }"
  >
    <template #body>
      <UForm id="service-form" ref="form" :schema="serviceInput" :state="state" class="space-y-5" @submit="save($event.data)">
        <SettingsActionError :error="error" />
        <UFormField label="Name" name="name" required>
          <UInput v-model="state.name" placeholder="Bridal makeup" />
        </UFormField>
        <UFormField label="Description" name="description" hint="Optional">
          <UTextarea v-model.nullable="state.description" :rows="3" autoresize :maxrows="8" />
        </UFormField>
        <UFormField label="Photo" name="imageAssetId" hint="Optional">
          <SettingsImageUpload :image-url="imageUrl" label="Service photo" :max-size="1200" placeholder-icon="i-lucide-image" :upload="uploadImage" :remove="removeImage" />
        </UFormField>
        <div class="grid gap-5 sm:grid-cols-2">
          <UFormField label="Price" name="priceMinor" required>
            <PaymentsMoneyInput v-model="state.priceMinor" :currency="currency" />
          </UFormField>
          <UFormField v-if="BOOKING_PAYMENTS" label="Deposit" name="depositMinor" help="Use 0 if you do not ask for one.">
            <PaymentsMoneyInput v-model="state.depositMinor" :currency="currency" />
          </UFormField>
          <UFormField label="Duration in minutes" name="durationMinutes" required :help="formatDuration(state.durationMinutes ?? 0)">
            <UInputNumber v-model="state.durationMinutes" :min="5" :max="1440" :step="5" :step-snapping="false" />
          </UFormField>
          <UFormField label="Buffer in minutes" name="bufferMinutes" help="Kept free after each appointment.">
            <UInputNumber v-model="state.bufferMinutes" :min="0" :max="480" :step="5" :step-snapping="false" />
          </UFormField>
        </div>
        <UFormField name="isActive">
          <USwitch v-model="state.isActive" label="Open for booking" description="Hidden services keep their past bookings." />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="service-form" :label="service ? 'Save changes' : 'Add service'" :loading="pending" />
    </template>
  </USlideover>
</template>
