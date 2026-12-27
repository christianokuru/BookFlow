<script setup lang="ts">
/** Frame for pages that belong to a business: its name leads, BookFlow stays in the footer. */
defineProps<{
  business?: { name: string, slug: string, logoUrl: string | null, verified: boolean } | null
  /** Leaves room for a bar fixed to the bottom of small screens. */
  bottomBar?: boolean
  poweredBy?: boolean
}>()
</script>

<template>
  <div class="aurora flex min-h-dvh flex-col" :class="{ 'pb-24 lg:pb-0': bottomBar }">
    <header class="border-b border-default bg-default/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div class="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
        <NuxtLink
          v-if="business"
          :to="`/${business.slug}`"
          class="flex min-h-11 min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <PublicBusinessMark :name="business.name" :logo-url="business.logoUrl" :size="28" />
          <span class="truncate font-semibold text-highlighted">{{ business.name }}</span>
          <UIcon v-if="business.verified" name="i-lucide-badge-check" class="-ms-1 size-4.5 shrink-0 text-primary" />
          <span v-if="business.verified" class="sr-only">Verified by BookFlow</span>
        </NuxtLink>
        <NuxtLink v-else to="/" aria-label="BookFlow home" class="rounded-lg focus-visible:outline-2 focus-visible:outline-primary">
          <AppLogo :size="26" />
        </NuxtLink>
        <AppColorModeButton class="ms-auto" />
      </div>
    </header>

    <main class="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
      <slot />
    </main>

    <footer class="border-t border-default pb-[env(safe-area-inset-bottom)]">
      <div class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 px-4 py-3 text-sm text-muted sm:px-6">
        <NuxtLink
          v-if="poweredBy && business"
          :to="{ path: '/', query: { ref: business.slug } }"
          class="inline-flex min-h-11 items-center gap-2 hover:text-highlighted"
        >
          <AppLogo :size="18" :show-text="false" aria-hidden="true" />
          Powered by BookFlow
        </NuxtLink>
        <nav aria-label="Legal" class="flex gap-5">
          <NuxtLink to="/privacy" class="inline-flex min-h-11 items-center hover:text-highlighted">Privacy</NuxtLink>
          <NuxtLink to="/terms" class="inline-flex min-h-11 items-center hover:text-highlighted">Terms</NuxtLink>
        </nav>
      </div>
    </footer>
  </div>
</template>
