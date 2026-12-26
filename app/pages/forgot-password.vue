<script setup lang="ts">
import type { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'Reset your password' })

const state = reactive({ email: '' })
const sentTo = ref('')
const errorMessage = ref('')
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)

async function submit({ data }: FormSubmitEvent<z.output<typeof emailForm>>) {
  errorMessage.value = ''
  const { error } = await authClient.requestPasswordReset({ email: data.email, redirectTo: '/reset-password' })
  if (error) errorMessage.value = authErrorMessage(error)
  else sentTo.value = data.email
}
</script>

<template>
  <div>
    <template v-if="sentTo">
      <AuthHeading icon="i-lucide-mail-check" title="Check your email">
        <p class="mt-2 text-sm text-muted">
          If <strong class="font-medium text-highlighted">{{ sentTo }}</strong> has a BookFlow account, a reset link is on its way. It works for one hour.
        </p>
      </AuthHeading>
      <UButton color="neutral" variant="subtle" size="xl" block label="Use a different email" @click="() => { sentTo = '' }" />
    </template>
    <template v-else>
      <AuthHeading title="Reset your password" description="Enter your email and we will send you a link to choose a new one." />
      <UForm v-slot="{ loading }" method="post" :schema="emailForm" :state="state" class="space-y-4" @submit="submit" @error="attempted = true">
        <UFormField label="Email" name="email" :eager-validation="attempted">
          <UInput v-model="state.email" type="email" autocomplete="email" inputmode="email" size="xl" autofocus />
        </UFormField>
        <AppFormError :message="errorMessage" />
        <UButton type="submit" label="Send reset link" size="xl" block :loading="loading" />
      </UForm>
    </template>
    <p class="mt-6 text-center text-sm">
      <NuxtLink to="/login" class="font-medium text-primary hover:underline">Back to sign in</NuxtLink>
    </p>
  </div>
</template>
