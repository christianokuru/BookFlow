<script setup lang="ts">
const { current } = useNavigation()
</script>

<template>
  <div class="aurora min-h-dvh">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-inverted focus:px-4 focus:py-2 focus:text-inverted">Skip to content</a>
    <AppSidebar class="fixed inset-y-3 start-3 z-40 hidden w-56 lg:flex" />
    <div class="lg:ps-62">
      <header class="sticky top-0 z-30 border-b border-default bg-default/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:border-0 lg:bg-transparent lg:px-3 lg:pt-3 lg:backdrop-blur-none">
        <div class="flex h-14 items-center gap-3 px-4 lg:glass">
          <AppLogo :size="28" :show-text="false" class="lg:hidden" />
          <p class="text-sm font-medium text-highlighted">BookFlow admin</p>
          <p v-if="current" class="hidden items-center gap-3 text-sm text-muted lg:flex">
            <span aria-hidden="true" class="text-dimmed">/</span>{{ current.label }}
          </p>
          <div class="ms-auto flex items-center gap-1">
            <AppColorModeButton class="hidden sm:inline-flex" />
            <AppProfileMenu />
          </div>
        </div>
      </header>
      <main id="main" tabindex="-1" class="mx-auto max-w-[88rem] px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:px-3 lg:pt-5 lg:pb-8">
        <slot />
      </main>
    </div>
    <AppTabBar class="lg:hidden" />
  </div>
</template>
