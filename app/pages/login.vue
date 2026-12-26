<script setup lang="ts">
import type { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'Sign in' })

const route = useRoute()
const { refreshMe } = useMe()
const pendingEmail = usePendingEmail()

const redirect = computed(() => safeRedirect(route.query.redirect))
const state = reactive({ email: '', password: '' })
const errorMessage = ref(googleErrorMessage(route.query.error))
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)

async function submit({ data }: FormSubmitEvent<z.output<typeof loginForm>>) {
  errorMessage.value = ''
  const { error } = await authClient.signIn.email({ ...data, callbackURL: verificationCallback(redirect.value) })
  if (error?.code === 'EMAIL_NOT_VERIFIED') {
    // The server has just sent a fresh verification email.
    pendingEmail.value = data.email
    await navigateTo({ path: '/verify-email', query: { redirect: route.query.redirect } })
    return
  }
  if (error) {
    errorMessage.value = authErrorMessage(error)
    return
  }
  try {
    await refreshMe()
    await navigateTo(redirect.value)
  } catch (failure) {
    errorMessage.value = toApiError(failure).message
  }
}
</script>

<template>
  <div>
    <AuthHeading title="Sign in" description="Welcome back. Your bookings are waiting." />
    <AuthGoogle @error="errorMessage = $event" />
    <UForm v-slot="{ loading }" method="post" :schema="loginForm" :state="state" class="space-y-4" @submit="submit" @error="attempted = true">
      <UFormField label="Email" name="email" :eager-validation="attempted">
        <UInput v-model="state.email" type="email" autocomplete="email" inputmode="email" size="xl" autofocus />
      </UFormField>
      <UFormField label="Password" name="password" :eager-validation="attempted">
        <template #hint>
          <NuxtLink to="/forgot-password" class="text-sm text-primary hover:underline">Forgot password?</NuxtLink>
        </template>
        <AuthPasswordInput v-model="state.password" autocomplete="current-password" />
      </UFormField>
      <AppFormError :message="errorMessage" />
      <UButton type="submit" label="Sign in" size="xl" block :loading="loading" />
    </UForm>
    <p class="mt-6 text-center text-sm text-muted">
      New to BookFlow?
      <NuxtLink :to="{ path: '/register', query: route.query }" class="font-medium text-primary hover:underline">Create an account</NuxtLink>
    </p>
  </div>
</template>
