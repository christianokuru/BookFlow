<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()

const content = computed(() => {
  if (props.error.statusCode === 404) return { title: 'Page not found', text: 'The link may be old, or the page may have moved.' }
  if (props.error.statusCode === 503) return { title: 'We could not reach BookFlow', text: 'Check your connection and try again.' }
  return { title: 'Something went wrong', text: 'The problem is on our side. Please try again in a moment.' }
})

useHead({ title: () => content.value.title })
const reload = () => reloadNuxtApp({ force: true })
</script>

<template>
  <UApp>
    <div class="aurora flex min-h-dvh flex-col items-center justify-center gap-8 px-4">
      <AppLogo :size="36" />
      <main class="glass w-full max-w-md p-8 text-center">
        <p class="text-sm font-medium text-muted">{{ error.statusCode }}</p>
        <h1 class="mt-1 text-2xl font-semibold tracking-tight text-highlighted">{{ content.title }}</h1>
        <p class="mt-2 text-muted">{{ content.text }}</p>
        <div class="mt-6 flex justify-center gap-2">
          <UButton v-if="error.statusCode !== 404" label="Try again" icon="i-lucide-refresh-cw" @click="reload" />
          <UButton label="Go to homepage" color="neutral" variant="subtle" @click="clearError({ redirect: '/' })" />
        </div>
      </main>
    </div>
  </UApp>
</template>
