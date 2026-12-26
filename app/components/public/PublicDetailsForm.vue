<script setup lang="ts">
import type { FormError, FormSubmitEvent } from '@nuxt/ui'
import type { z } from 'zod'
import { publicBookingInput } from '#shared/schemas/booking'
import type { BookingDraft } from '~/composables/useBookingDraft'

const props = defineProps<{ id: string, draft: BookingDraft, businessName: string, serverErrors: FormError[] }>()
type Details = Pick<BookingDraft, 'customer' | 'note'>
const emit = defineEmits<{
  /** Raw text as it is typed, so leaving the step loses nothing. */
  edit: [details: Details]
  /** Validated and normalised. */
  submit: [details: Details]
}>()

const schema = publicBookingInput.shape.customer.extend({ note: publicBookingInput.shape.note })
const state = reactive({ ...props.draft.customer, note: props.draft.note })
const form = useTemplateRef('form')

watch(state, ({ note, ...customer }) => emit('edit', { customer, note }))
onMounted(() => {
  if (props.serverErrors.length) form.value?.setErrors(props.serverErrors)
})

function onSubmit({ data }: FormSubmitEvent<z.output<typeof schema>>) {
  const { note, ...customer } = data
  emit('submit', { customer, note: note ?? '' })
}
</script>

<template>
  <UForm :id="id" ref="form" method="post" :schema="schema" :state="state" class="space-y-5" @submit="onSubmit">
    <UFormField label="Full name" name="name" required>
      <UInput v-model="state.name" autocomplete="name" enterkeyhint="next" size="xl" />
    </UFormField>
    <UFormField label="Phone number" name="phone" required :help="`${businessName} may call or message you about this appointment.`">
      <UInput v-model="state.phone" type="tel" autocomplete="tel" inputmode="tel" placeholder="0803 123 4567" enterkeyhint="next" size="xl" />
    </UFormField>
    <UFormField label="Email" name="email" required help="Your booking details and a link to change them are sent here.">
      <UInput v-model="state.email" type="email" autocomplete="email" inputmode="email" enterkeyhint="next" size="xl" />
    </UFormField>
    <UFormField label="Note" name="note" hint="Optional">
      <UTextarea v-model="state.note" :rows="3" :maxlength="500" placeholder="Anything they should know before you arrive" size="xl" />
    </UFormField>
  </UForm>
</template>
