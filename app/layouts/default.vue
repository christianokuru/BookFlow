<script setup lang="ts">
const { me } = useMe()
useSmoothScroll()
const year = new Date().getFullYear()
const links = [
  { label: 'Features', to: '/#features' },
  { label: 'Pricing', to: '/pricing' }
]
</script>

<template>
  <div class="aurora flex min-h-dvh flex-col">
    <header class="sticky top-0 z-40 border-b border-default bg-default/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <UContainer class="flex h-16 items-center gap-6">
        <NuxtLink to="/" class="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" aria-label="BookFlow home">
          <AppLogo :size="30" />
        </NuxtLink>
        <nav aria-label="Main" class="hidden gap-1 md:flex">
          <UButton v-for="link in links" :key="link.to" :to="link.to" :label="link.label" color="neutral" variant="ghost" />
        </nav>
        <div class="ms-auto flex items-center gap-1 sm:gap-2">
          <AppColorModeButton class="hidden sm:inline-flex" />
          <UButton v-if="me" to="/dashboard" label="Dashboard" trailing-icon="i-lucide-arrow-right" />
          <template v-else>
            <UButton to="/login" label="Sign in" color="neutral" variant="ghost" />
            <UButton to="/register" label="Get started" />
          </template>
        </div>
      </UContainer>
    </header>

    <main class="flex-1">
      <slot />
    </main>

    <footer class="border-t border-default pb-[env(safe-area-inset-bottom)]">
      <UContainer class="flex flex-col items-start gap-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex items-center gap-4">
          <AppLogo :size="24" :show-text="false" />
          <p class="text-sm text-muted">&copy; {{ year }} BookFlow</p>
        </div>
        <nav aria-label="Footer" class="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
          <NuxtLink v-for="link in links" :key="link.to" :to="link.to" class="hover:text-highlighted">{{ link.label }}</NuxtLink>
          <NuxtLink to="/privacy" class="hover:text-highlighted">Privacy</NuxtLink>
          <NuxtLink to="/terms" class="hover:text-highlighted">Terms</NuxtLink>
          <NuxtLink to="/login" class="hover:text-highlighted">Sign in</NuxtLink>
        </nav>
      </UContainer>
    </footer>
  </div>
</template>
