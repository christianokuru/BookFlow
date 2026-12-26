<script setup lang="ts">
import type { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({ layout: 'auth' })
useSeoMeta({ title: 'Choose a new password', robots: 'noindex', referrer: 'no-referrer' })

const route = useRoute()
const { me } = useMe()

const token = typeof route.query.token === 'string' ? route.query.token : ''
const status = ref<'form' | 'invalid' | 'done'>(token && !route.query.error ? 'form' : 'invalid')
const state = reactive({ password: '', confirm: '' })
const errorMessage = ref('')
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)

async function submit({ data }: FormSubmitEvent<z.output<typeof resetForm>>) {
  errorMessage.value = ''
  const { error } = await authClient.resetPassword({ newPassword: data.password, token })
  if (error?.code === 'INVALID_TOKEN') {
    status.value = 'invalid'
  } else if (error) {
    errorMessage.value = authErrorMessage(error)
  } else {
    // A reset signs the account out everywhere, including here.
    me.value = null
    status.value = 'done'
  }
}
</script>

<template>
  <div>
    <template v-if="status === 'done'">
      <AuthHeading icon="i-lucide-circle-check" color="success" title="Password changed" description="You have been signed out on every device. Sign in with your new password." />
      <UButton to="/login" label="Sign in" size="xl" block />
    </template>
    <template v-else-if="status === 'invalid'">
      <AuthHeading icon="i-lucide-link-2-off" color="error" title="This link no longer works" description="Reset links expire after one hour and can be used once." />
      <UButton to="/forgot-password" label="Send a new link" size="xl" block />
    </template>
    <template v-else>
      <AuthHeading title="Choose a new password" description="You will be signed out on every device." />
      <UForm v-slot="{ loading }" method="post" :schema="resetForm" :state="state" class="space-y-4" @submit="submit" @error="attempted = true">
        <UFormField label="New password" name="password" :eager-validation="attempted" help="At least 10 characters.">
          <AuthPasswordInput v-model="state.password" autocomplete="new-password" />
        </UFormField>
        <UFormField label="Repeat new password" name="confirm" :eager-validation="attempted">
          <AuthPasswordInput v-model="state.confirm" autocomplete="new-password" />
        </UFormField>
        <AppFormError :message="errorMessage" />
        <UButton type="submit" label="Save password" size="xl" block :loading="loading" />
      </UForm>
    </template>
  </div>
</template>
