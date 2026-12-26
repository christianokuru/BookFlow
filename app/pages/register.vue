<script setup lang="ts">
import type { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'

definePageMeta({ layout: 'auth', middleware: 'guest' })
useSeoMeta({ title: 'Create your account', description: 'Set up online booking for your business in a few minutes.' })

const route = useRoute()
const pendingEmail = usePendingEmail()

const redirect = computed(() => safeRedirect(route.query.redirect, '/onboarding'))
const state = reactive({ name: '', email: '', password: '' })
const errorMessage = ref(googleErrorMessage(route.query.error))
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)

async function submit({ data }: FormSubmitEvent<z.output<typeof registerForm>>) {
  errorMessage.value = ''
  const { error } = await authClient.signUp.email({ ...data, callbackURL: verificationCallback(redirect.value) })
  if (error) {
    errorMessage.value = authErrorMessage(error)
    return
  }
  // Same screen whether or not the address already had an account.
  pendingEmail.value = data.email
  await navigateTo({ path: '/verify-email', query: { redirect: route.query.redirect } })
}
</script>

<template>
  <div>
    <AuthHeading title="Create your account" description="Free to start. No card needed." />
    <AuthGoogle @error="errorMessage = $event" />
    <UForm v-slot="{ loading }" method="post" :schema="registerForm" :state="state" class="space-y-4" @submit="submit" @error="attempted = true">
      <UFormField label="Your name" name="name" :eager-validation="attempted">
        <UInput v-model="state.name" autocomplete="name" size="xl" autofocus />
      </UFormField>
      <UFormField label="Email" name="email" :eager-validation="attempted">
        <UInput v-model="state.email" type="email" autocomplete="email" inputmode="email" size="xl" />
      </UFormField>
      <UFormField label="Password" name="password" :eager-validation="attempted" help="At least 10 characters.">
        <AuthPasswordInput v-model="state.password" autocomplete="new-password" />
      </UFormField>
      <AppFormError :message="errorMessage" />
      <UButton type="submit" label="Create account" size="xl" block :loading="loading" />
    </UForm>
    <p class="mt-6 text-center text-sm text-muted">
      Already have an account?
      <NuxtLink :to="{ path: '/login', query: route.query }" class="font-medium text-primary hover:underline">Sign in</NuxtLink>
    </p>
  </div>
</template>
