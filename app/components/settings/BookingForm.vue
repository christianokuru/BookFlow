<script setup lang="ts">
import type { z } from 'zod'
import type { SettingsDto, SubscriptionDto } from '#shared/types/api'
import { updateSettingsInput } from '#shared/schemas/business'
import { useAction } from '~/composables/useAction'

type State = Omit<SettingsDto, 'cancellationPolicy' | 'bookingInstructions'> & { cancellationPolicy: string, bookingInstructions: string }

const { api, business, can } = useBusiness()
const { data: settings, error: loadError, refresh } = useFetch<SettingsDto>(() => `${api.value}/settings`)
const { data: subscription } = useFetch<SubscriptionDto>(() => `${api.value}/subscription`)
const canBrand = computed(() => subscription.value?.plan.features.customBrandColor ?? false)

const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const toState = (dto: SettingsDto): State => ({ ...dto, cancellationPolicy: dto.cancellationPolicy ?? '', bookingInstructions: dto.bookingInstructions ?? '' })
const state = reactive({} as State)
const ready = ref(false)
function reset() {
  if (!settings.value) return
  Object.assign(state, toState(settings.value))
  ready.value = true
  form.value?.clear()
  clearError()
}
watch(settings, reset, { immediate: true })
const dirty = computed(() => {
  if (!settings.value || !ready.value) return false
  const saved = toState(settings.value)
  return (Object.keys(saved) as (keyof State)[]).some(key => saved[key] !== state[key])
})

async function save(body: z.output<typeof updateSettingsInput>) {
  await run(async () => {
    settings.value = await $fetch<SettingsDto>(`${api.value}/settings`, { method: 'PATCH', body })
  }, { success: 'Booking settings saved', form: form.value })
}

const HOUR = 60
const DAY = 24 * HOUR
const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`
const formatNotice = (minutes: number) => {
  if (minutes === 0) return 'No minimum'
  return minutes % DAY === 0 ? plural(minutes / DAY, 'day') : formatDuration(minutes)
}
const formatHours = (hours: number) => hours && hours % 24 === 0 ? plural(hours / 24, 'day') : plural(hours, 'hour')
const formatWindow = (hours: number) => hours ? `${formatHours(hours)} before` : 'Until it starts'
const formatReminder = (hours: number) => hours ? `${formatHours(hours)} before` : 'No reminder'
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
    <AppPanel title="Your booking page" description="Share this link with customers.">
      <AppShareLink :slug="business!.slug" :name="business!.name" class="max-w-lg" />
    </AppPanel>

    <UForm ref="form" :schema="updateSettingsInput" :state="state" class="space-y-6" @submit="save($event.data)">
      <SettingsActionError :error="error" />

      <AppPanel title="Taking bookings">
        <div class="space-y-5">
          <UFormField name="bookingEnabled">
            <USwitch v-model="state.bookingEnabled" label="Accept online bookings" description="When off, your page stays visible but customers cannot book. You can still add bookings yourself." />
          </UFormField>
          <UFormField name="autoConfirm">
            <USwitch v-model="state.autoConfirm" label="Confirm bookings automatically" description="When off, each booking waits as pending until you confirm it. The time is held meanwhile." />
          </UFormField>
        </div>
        <div class="mt-6 grid gap-5 sm:grid-cols-3">
          <UFormField label="Minimum notice" name="minNoticeMinutes" help="How late customers can book.">
            <SettingsNumberSelect v-model="state.minNoticeMinutes" :options="[0, 30, HOUR, 2 * HOUR, 4 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 7 * DAY]" :format="formatNotice" />
          </UFormField>
          <UFormField label="Book ahead" name="maxAdvanceDays" help="How far in the future.">
            <SettingsNumberSelect v-model="state.maxAdvanceDays" :options="[7, 14, 30, 60, 90, 180, 365]" :format="days => `Up to ${plural(days, 'day')}`" />
          </UFormField>
          <UFormField label="Start times" name="slotIntervalMinutes" help="Gap between offered times.">
            <SettingsNumberSelect v-model="state.slotIntervalMinutes" :options="[10, 15, 20, 30, 45, 60, 90, 120]" :format="minutes => `Every ${formatDuration(minutes)}`" />
          </UFormField>
        </div>
      </AppPanel>

      <AppPanel title="Changes and reminders" description="What customers can do from the link in their email.">
        <div class="space-y-5">
          <UFormField name="allowCustomerCancel">
            <USwitch v-model="state.allowCustomerCancel" label="Customers can cancel" />
          </UFormField>
          <UFormField name="allowCustomerReschedule">
            <USwitch v-model="state.allowCustomerReschedule" label="Customers can reschedule" />
          </UFormField>
        </div>
        <div class="mt-6 grid gap-5 sm:grid-cols-2">
          <UFormField label="Last moment for changes" name="changeWindowHours" help="After this, customers have to contact you.">
            <SettingsNumberSelect v-model="state.changeWindowHours" :options="[0, 2, 6, 12, 24, 48, 72, 168]" :format="formatWindow" :disabled="!state.allowCustomerCancel && !state.allowCustomerReschedule" />
          </UFormField>
          <UFormField label="Email reminder" name="reminderHoursBefore" help="Sent for confirmed bookings.">
            <SettingsNumberSelect v-model="state.reminderHoursBefore" :options="[0, 2, 6, 12, 24, 48, 72]" :format="formatReminder" />
          </UFormField>
        </div>
      </AppPanel>

      <AppPanel title="Messages">
        <div class="space-y-5">
          <UFormField label="Booking instructions" name="bookingInstructions" hint="Optional" help="Directions, what to bring, how to prepare.">
            <UTextarea v-model="state.bookingInstructions" :rows="3" autoresize :maxrows="10" />
          </UFormField>
          <UFormField label="Cancellation policy" name="cancellationPolicy" hint="Optional" help="Customers see this before they book.">
            <UTextarea v-model="state.cancellationPolicy" :rows="3" autoresize :maxrows="10" />
          </UFormField>
        </div>
      </AppPanel>

      <AppPanel title="Brand colour" description="Used for buttons and highlights on your booking page.">
        <div class="flex flex-wrap items-center gap-4">
          <input v-model="state.brandColor" type="color" aria-label="Pick a brand colour" :disabled="!canBrand" class="h-11 w-16 cursor-pointer rounded-lg border border-default bg-elevated p-1 focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60">
          <UFormField name="brandColor">
            <UInput v-model="state.brandColor" aria-label="Brand colour as hex" maxlength="7" :disabled="!canBrand" class="w-32 font-mono" />
          </UFormField>
          <p v-if="subscription && !canBrand" class="text-sm text-muted">
            Included from the Starter plan.
            <NuxtLink v-if="can('billing:read')" to="/dashboard/billing" class="font-medium text-primary underline-offset-4 hover:underline">See plans</NuxtLink>
          </p>
        </div>
      </AppPanel>

      <SettingsSaveBar :dirty="dirty" :saving="pending" @discard="reset" />
    </UForm>
    <SettingsUnsavedGuard :dirty="dirty" />
  </div>
</template>
