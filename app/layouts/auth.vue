<template>
  <div class="aurora flex min-h-dvh flex-col items-center justify-center px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))]">
    <NuxtLink to="/" class="mb-8 rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" aria-label="BookFlow home">
      <AppLogo :size="36" />
    </NuxtLink>
    <main class="glass w-full max-w-md p-6 sm:p-8">
      <slot />
    </main>
  </div>
</template>
