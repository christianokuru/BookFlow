<script setup lang="ts">
import type { Form } from '@nuxt/ui'
import type { BusinessDto } from '#shared/types/api'
import { businessProfileInput } from '#shared/schemas/business'
import type { BusinessCategory, Currency } from '#shared/utils/constants'

definePageMeta({ layout: false, middleware: 'auth' })
useHead({ title: 'Set up your business' })

const STEPS = [
  { title: 'Tell us about your business', text: 'This is what customers see on your booking page.', schema: businessProfileInput.pick({ name: true, category: true, description: true }) },
  { title: 'Where can customers reach you?', text: 'Shown on your booking page and in booking emails.', schema: businessProfileInput.pick({ email: true, phone: true, address: true, city: true, timezone: true, currency: true }) },
  { title: 'Choose your booking link', text: 'The address you share on WhatsApp, Instagram and business cards.', schema: businessProfileInput.pick({ slug: true }) },
  { title: 'Add your logo', text: 'Optional. You can add or change it later in settings.', schema: undefined }
]

const route = useRoute()
const { me, refreshMe } = useMe()
const { businesses, selectBusiness } = useBusiness()
const signOut = useSignOut()
const toast = useToast()

const browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
const state = reactive({
  name: '',
  category: undefined as BusinessCategory | undefined,
  description: '',
  email: me.value?.user.email ?? '',
  phone: '',
  address: '',
  city: '',
  timezone: isValidTimezone(browserTimezone) && browserTimezone !== 'UTC' ? browserTimezone : 'Africa/Lagos',
  currency: 'NGN' as Currency,
  slug: ''
})
const logo = ref<Blob | null>(null)
const slugEdited = ref(false)
const slugAvailable = ref(false)
const slugField = useTemplateRef<{ check: () => Promise<void> }>('slugField')
const form = useTemplateRef<Form<never>>('form')
const saving = ref(false)
const errorMessage = ref('')
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)
const created = ref<BusinessDto | null>(null)

/** The step lives in the URL so the browser's back button works; it never skips past validated steps. */
const reached = ref(1)
const step = computed(() => Math.min(Math.max(Number(route.query.step) || 1, 1), reached.value))
const current = computed(() => STEPS[step.value - 1]!)
const isLast = computed(() => step.value === STEPS.length)
async function goTo(target: number) {
  await navigateTo({ query: target > 1 ? { step: target } : {} })
}

// The category cards are not a Nuxt UI input, so the form does not hear about them.
watch(() => state.category, () => { if (attempted.value) form.value?.validate({ name: 'category' as never, silent: true }) })

watch(() => state.name, (name) => { if (!slugEdited.value) state.slug = slugify(name) })

const heading = useTemplateRef<HTMLElement>('heading')
watch([step, created], async () => {
  errorMessage.value = ''
  attempted.value = false
  await nextTick()
  heading.value?.focus()
  window.scrollTo({ top: 0 })
})

const timezones = Intl.supportedValuesOf('timeZone').map(value => ({ label: value.replaceAll('_', ' '), value }))
if (!timezones.some(t => t.value === state.timezone)) timezones.unshift({ label: state.timezone.replaceAll('_', ' '), value: state.timezone })

async function next() {
  if (step.value === 3 && !slugAvailable.value) return
  if (isLast.value) return create()
  reached.value = Math.max(reached.value, step.value + 1)
  await goTo(step.value + 1)
}

async function create() {
  saving.value = true
  errorMessage.value = ''
  try {
    const business = await $fetch<BusinessDto>('/api/businesses', { method: 'POST', body: state })
    if (logo.value) await uploadLogo(business.id, logo.value)
    await refreshMe().catch(() => null)
    selectBusiness(business.id)
    created.value = business
  } catch (error) {
    const { message, fields } = toApiError(error)
    if (fields?.slug) {
      await goTo(3)
      await slugField.value?.check()
    }
    // Set last: changing step clears the message.
    await nextTick()
    errorMessage.value = message
  } finally {
    saving.value = false
  }
}

/** The business exists by now, so a failed logo is a warning rather than a dead end. */
async function uploadLogo(businessId: string, blob: Blob) {
  try {
    await $fetch(`/api/businesses/${businessId}/logo`, { method: 'PUT', body: blob, headers: { 'Content-Type': blob.type } })
  } catch {
    toast.add({ title: 'Your logo was not saved', description: 'You can add it again in settings.', color: 'warning' })
  }
}
</script>

<template>
  <div class="aurora min-h-dvh pt-[env(safe-area-inset-top)] pb-[calc(2rem+env(safe-area-inset-bottom))]">
    <header class="mx-auto flex h-16 max-w-2xl items-center justify-between px-4">
      <AppLogo :size="30" />
      <UButton v-if="businesses.length && !created" to="/dashboard" color="neutral" variant="ghost" label="Back to dashboard" />
      <UButton v-else-if="!created" color="neutral" variant="ghost" label="Sign out" @click="signOut" />
    </header>

    <main class="mx-auto mt-4 max-w-2xl px-4 sm:mt-10">
      <div v-if="created" class="glass glow-primary p-6 text-center sm:p-10">
        <span class="mx-auto grid size-14 place-items-center rounded-lg border border-success/30 bg-success/10 text-success"><UIcon name="i-lucide-check" class="size-7" /></span>
        <h1 ref="heading" tabindex="-1" class="mt-5 text-2xl font-semibold tracking-tight text-highlighted outline-none">{{ created.name }} is ready</h1>
        <p class="mx-auto mt-2 max-w-md text-muted">This is your booking link. Add a service next so customers have something to book.</p>
        <AppShareLink class="mx-auto mt-6 max-w-md text-start" :slug="created.slug" :name="created.name" />
        <div class="mt-8 flex flex-col-reverse justify-center gap-2 sm:flex-row">
          <UButton to="/dashboard" color="neutral" variant="ghost" size="xl" label="Go to dashboard" class="justify-center" />
          <UButton to="/dashboard/services" size="xl" label="Add your first service" trailing-icon="i-lucide-arrow-right" class="justify-center" />
        </div>
      </div>

      <div v-else class="glass p-6 sm:p-8">
        <OnboardingProgress :step="step" :titles="STEPS.map(s => s.title)" />
        <h1 ref="heading" tabindex="-1" class="mt-6 text-2xl font-semibold tracking-tight text-highlighted outline-none">{{ current.title }}</h1>
        <p class="mt-1 text-sm text-muted">{{ current.text }}</p>

        <UForm ref="form" :key="step" method="post" :schema="current.schema" :state="state" class="mt-6 space-y-5" @submit="next" @error="attempted = true">
          <template v-if="step === 1">
            <UFormField label="Business name" name="name" :eager-validation="attempted">
              <UInput v-model="state.name" size="xl" autocomplete="organization" :maxlength="100" />
            </UFormField>
            <UFormField label="What do you do?" name="category" :eager-validation="attempted">
              <OnboardingCategoryPicker v-model="state.category" />
            </UFormField>
            <UFormField label="Short description" name="description" :eager-validation="attempted" hint="Optional">
              <UTextarea v-model="state.description" size="xl" :rows="3" autoresize :maxlength="1000" />
            </UFormField>
          </template>

          <template v-else-if="step === 2">
            <div class="grid gap-5 sm:grid-cols-2">
              <UFormField label="Business email" name="email" :eager-validation="attempted" help="New bookings are sent here.">
                <UInput v-model="state.email" type="email" size="xl" autocomplete="email" />
              </UFormField>
              <UFormField label="Phone" name="phone" :eager-validation="attempted" hint="Optional">
                <UInput v-model="state.phone" type="tel" size="xl" autocomplete="tel" />
              </UFormField>
              <UFormField label="Address" name="address" :eager-validation="attempted" hint="Optional">
                <UInput v-model="state.address" size="xl" autocomplete="street-address" :maxlength="200" />
              </UFormField>
              <UFormField label="City" name="city" :eager-validation="attempted" hint="Optional">
                <UInput v-model="state.city" size="xl" autocomplete="address-level2" :maxlength="100" />
              </UFormField>
              <UFormField label="Timezone" name="timezone" :eager-validation="attempted" help="All booking times use this.">
                <USelectMenu v-model="state.timezone" :aria-label="`Timezone: ${state.timezone}`" :items="timezones" value-key="value" size="xl" />
              </UFormField>
              <UFormField label="Currency" name="currency" :eager-validation="attempted">
                <USelect v-model="state.currency" :items="[...CURRENCIES]" size="xl" />
              </UFormField>
            </div>
          </template>

          <template v-else-if="step === 3">
            <OnboardingSlugField ref="slugField" v-model="state.slug" v-model:available="slugAvailable" @edit="slugEdited = true" />
            <OnboardingPreview :name="state.name" :slug="state.slug" :category="state.category" :city="state.city" />
          </template>

          <OnboardingLogoPicker v-else v-model="logo" :name="state.name" />

          <AppFormError :message="errorMessage" />
          <div class="flex items-center justify-between gap-3 pt-2">
            <UButton v-if="step > 1" color="neutral" variant="ghost" size="xl" icon="i-lucide-arrow-left" label="Back" :disabled="saving" @click="goTo(step - 1)" />
            <UButton
              type="submit"
              size="xl"
              class="ms-auto"
              :label="isLast ? (logo ? 'Finish' : 'Skip and finish') : 'Continue'"
              :loading="saving"
              :disabled="step === 3 && !slugAvailable"
            />
          </div>
        </UForm>
      </div>
    </main>
  </div>
</template>
