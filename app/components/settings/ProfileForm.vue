<script setup lang="ts">
import type { z } from 'zod'
import type { BusinessDto } from '#shared/types/api'
import { businessProfileInput } from '#shared/schemas/business'
import { BUSINESS_CATEGORIES, BUSINESS_CATEGORY_LABELS, CURRENCIES } from '#shared/utils/constants'
import { useAction } from '~/composables/useAction'

type State = z.input<typeof businessProfileInput>
const FIELDS = ['name', 'category', 'description', 'email', 'phone', 'address', 'city', 'timezone', 'currency', 'slug'] as const

const { api } = useBusiness()
const { refreshMe } = useMe()
const { data: business, error: loadError, refresh } = useFetch<BusinessDto>(api)

const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const toState = (dto: BusinessDto) => Object.fromEntries(FIELDS.map(field => [field, dto[field] ?? ''])) as State
const state = reactive({} as State)
const ready = ref(false)
function reset() {
  if (!business.value) return
  Object.assign(state, toState(business.value))
  ready.value = true
  form.value?.clear()
  clearError()
}
watch(business, reset, { immediate: true })
const dirty = computed(() => !!business.value && ready.value && FIELDS.some(field => (business.value![field] ?? '') !== (state[field] ?? '')))

const categories = BUSINESS_CATEGORIES.map(value => ({ value, label: BUSINESS_CATEGORY_LABELS[value] }))
const timezones = computed(() => [...new Set([...Intl.supportedValuesOf('timeZone'), state.timezone])])

async function save(body: z.output<typeof businessProfileInput>) {
  await run(async () => {
    business.value = await $fetch<BusinessDto>(api.value, { method: 'PATCH', body })
    await refreshMe()
  }, { success: 'Profile saved', form: form.value })
}

const logoUrl = ref<string | null>(null)
watch(business, (dto) => { logoUrl.value = dto?.logoUrl ?? null }, { immediate: true })
/** The logo saves by itself, so it must not touch unsaved text fields. */
async function setLogo(request: Promise<{ logoUrl: string | null }>) {
  logoUrl.value = (await request).logoUrl
  await refreshMe()
}
const uploadLogo = (image: Blob) => setLogo($fetch<{ logoUrl: string | null }>(`${api.value}/logo`, { method: 'PUT', body: image, headers: { 'Content-Type': image.type } }))
const removeLogo = () => setLogo($fetch<{ logoUrl: string | null }>(`${api.value}/logo`, { method: 'DELETE' }))
</script>

<template>
  <AppPanel v-if="loadError">
    <AppErrorState :message="toApiError(loadError).message" @retry="refresh()" />
  </AppPanel>
  <div v-else-if="!ready" class="space-y-6" role="status" aria-label="Loading">
    <USkeleton class="h-40 rounded-2xl" />
    <USkeleton class="h-96 rounded-2xl" />
  </div>
  <div v-else class="space-y-6">
    <AppPanel title="Logo" description="Shown on your booking page and in emails. Saved as soon as you pick it.">
      <SettingsImageUpload :image-url="logoUrl" label="Logo" :max-size="512" placeholder-icon="i-lucide-store" :upload="uploadLogo" :remove="removeLogo" />
    </AppPanel>

    <UForm ref="form" :schema="businessProfileInput" :state="state" class="space-y-6" @submit="save($event.data)">
      <SettingsActionError :error="error" />
      <AppPanel title="Business details">
        <div class="grid gap-5 sm:grid-cols-2">
          <UFormField label="Business name" name="name" required>
            <UInput v-model="state.name" autocomplete="organization" />
          </UFormField>
          <UFormField label="Category" name="category" required>
            <USelect v-model="state.category" :items="categories" />
          </UFormField>
          <SettingsSlugField v-model="state.slug" :current="business!.slug" class="sm:col-span-2" />
          <UFormField label="Description" name="description" hint="Optional" class="sm:col-span-2">
            <UTextarea v-model.nullable="state.description" :rows="3" autoresize :maxrows="8" />
          </UFormField>
        </div>
      </AppPanel>

      <AppPanel title="Contact" description="Customers see these on your booking page and in their confirmation.">
        <div class="grid gap-5 sm:grid-cols-2">
          <UFormField label="Email" name="email" required help="New booking alerts are sent here.">
            <UInput v-model="state.email" type="email" inputmode="email" autocomplete="email" />
          </UFormField>
          <UFormField label="Phone" name="phone" hint="Optional">
            <UInput v-model.nullable="state.phone" type="tel" inputmode="tel" autocomplete="tel" />
          </UFormField>
          <UFormField label="Address" name="address" hint="Optional">
            <UInput v-model.nullable="state.address" autocomplete="street-address" />
          </UFormField>
          <UFormField label="City" name="city" hint="Optional">
            <UInput v-model.nullable="state.city" autocomplete="address-level2" />
          </UFormField>
        </div>
      </AppPanel>

      <AppPanel title="Region">
        <div class="grid gap-5 sm:grid-cols-2">
          <UFormField label="Timezone" name="timezone" required help="Opening hours and all times use this timezone.">
            <USelectMenu v-model="state.timezone" :items="timezones" :search-input="{ placeholder: 'Search timezones' }" />
          </UFormField>
          <UFormField label="Currency" name="currency" required help="Prices are not converted. Locked after your first booking.">
            <USelect v-model="state.currency" :items="[...CURRENCIES]" />
          </UFormField>
        </div>
      </AppPanel>

      <SettingsSaveBar :dirty="dirty" :saving="pending" @discard="reset" />
    </UForm>
    <SettingsUnsavedGuard :dirty="dirty" />
  </div>
</template>
