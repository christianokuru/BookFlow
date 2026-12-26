<script setup lang="ts">
import type { z } from 'zod'
import type { FormSubmitEvent } from '@nuxt/ui'

const RESEND_WAIT_SECONDS = 60

definePageMeta({
  layout: 'auth',
  /** The link in the email ends here with a new session: continue to where the person was going. */
  middleware: async (to) => {
    if (!to.query.verified || to.query.error) return
    const { me, refreshMe } = useMe()
    await refreshMe().catch(() => null)
    if (me.value) return navigateTo(safeRedirect(to.query.redirect, '/onboarding'))
  }
})

const route = useRoute()
const pendingEmail = usePendingEmail()

const status = computed(() => route.query.error ? 'error' : route.query.verified ? 'verified' : 'sent')
const heading = computed(() => ({
  error: { icon: 'i-lucide-link-2-off', color: 'error' as const, title: 'This link no longer works', description: 'Verification links expire after 24 hours. Enter your email to get a new one.' },
  verified: { icon: 'i-lucide-circle-check', color: 'success' as const, title: 'Email verified', description: 'Your address is confirmed. Sign in to continue.' },
  sent: { icon: 'i-lucide-mail-check', color: 'primary' as const, title: 'Check your email', description: undefined }
})[status.value])
useSeoMeta({ title: () => heading.value.title, robots: 'noindex' })

const state = reactive({ email: pendingEmail.value })
const errorMessage = ref('')
/** After a failed submit, errors clear while typing: on blur they would move the button being tapped. */
const attempted = ref(false)
const wait = ref(0)
let timer: ReturnType<typeof setInterval> | undefined
onBeforeUnmount(() => clearInterval(timer))

async function resend({ data }: FormSubmitEvent<z.output<typeof emailForm>>) {
  errorMessage.value = ''
  const { error } = await authClient.sendVerificationEmail({
    email: data.email,
    callbackURL: verificationCallback(safeRedirect(route.query.redirect, '/onboarding'))
  })
  if (error) {
    errorMessage.value = authErrorMessage(error)
    return
  }
  pendingEmail.value = data.email
  wait.value = RESEND_WAIT_SECONDS
  clearInterval(timer)
  timer = setInterval(() => { if (--wait.value <= 0) clearInterval(timer) }, 1000)
}
</script>

<template>
  <div>
    <AuthHeading v-bind="heading">
      <p v-if="status === 'sent'" class="mt-2 text-sm text-muted">
        We sent a verification link
        <template v-if="pendingEmail">to <strong class="font-medium text-highlighted">{{ pendingEmail }}</strong></template>.
        Open it on this device to continue. It can take a minute, so check spam too.
      </p>
    </AuthHeading>

    <UButton v-if="status === 'verified'" :to="{ path: '/login', query: { redirect: route.query.redirect } }" label="Sign in" size="xl" block />
    <UForm v-else v-slot="{ loading }" method="post" :schema="emailForm" :state="state" class="space-y-4" @submit="resend" @error="attempted = true">
      <UFormField v-if="status === 'error' || !pendingEmail" label="Email" name="email" :eager-validation="attempted">
        <UInput v-model="state.email" type="email" autocomplete="email" inputmode="email" size="xl" />
      </UFormField>
      <AppFormError :message="errorMessage" />
      <UButton
        type="submit"
        size="xl"
        block
        :color="status === 'error' ? 'primary' : 'neutral'"
        :variant="status === 'error' ? 'solid' : 'subtle'"
        :label="wait > 0 ? `Sent. Resend in ${wait}s` : 'Send a new link'"
        :disabled="wait > 0"
        :loading="loading"
      />
    </UForm>
    <p v-if="status !== 'verified'" class="mt-6 text-center text-sm">
      <NuxtLink :to="{ path: '/login', query: { redirect: route.query.redirect } }" class="font-medium text-primary hover:underline">Back to sign in</NuxtLink>
    </p>
  </div>
</template>
