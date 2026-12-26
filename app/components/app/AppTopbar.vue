<script setup lang="ts">
const { business, can } = useBusiness()
const { current } = useNavigation()
const { openNewBooking } = useNewBooking()
</script>

<template>
  <header class="sticky top-0 z-30 border-b border-default bg-default/70 pt-[env(safe-area-inset-top)] backdrop-blur-xl lg:border-0 lg:bg-transparent lg:px-3 lg:pt-3 lg:backdrop-blur-none">
    <div class="flex h-14 items-center gap-1 px-2 sm:px-4 lg:glass lg:px-2">
      <AppBusinessSwitcher />
      <p v-if="current" class="hidden items-center gap-3 text-sm text-muted lg:flex">
        <span aria-hidden="true" class="text-dimmed">/</span>{{ current.label }}
      </p>

      <div class="ms-auto flex items-center gap-1">
        <UPopover v-if="business" :content="{ align: 'end' }">
          <UButton icon="i-lucide-share-2" color="neutral" variant="ghost" aria-label="Share your booking page">
            <span class="hidden xl:inline">Booking page</span>
          </UButton>
          <template #content>
            <div class="w-80 max-w-[calc(100vw-2rem)] p-4">
              <p class="mb-3 text-sm font-medium text-highlighted">Your booking page</p>
              <AppShareLink :slug="business.slug" :name="business.name" />
            </div>
          </template>
        </UPopover>
        <AppColorModeButton class="hidden sm:inline-flex" />
        <UButton v-if="can('bookings:write')" icon="i-lucide-plus" class="mx-1" aria-label="New booking" @click="openNewBooking()">
          <span class="hidden sm:inline">New booking</span>
        </UButton>
        <AppProfileMenu />
      </div>
    </div>
  </header>
</template>
