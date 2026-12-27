<script setup lang="ts">
const { business } = useBusiness()
const { open: newBookingOpen } = useNewBooking()
</script>

<template>
  <div class="aurora min-h-dvh">
    <a href="#main" class="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-inverted focus:px-4 focus:py-2 focus:text-inverted">Skip to content</a>
    <AppSidebar class="fixed inset-y-3 start-3 z-40 hidden w-56 lg:flex" />
    <div class="lg:ps-62">
      <AppTopbar />
      <!-- Keyed by business: switching remounts the page, so no state leaks between tenants. -->
      <main id="main" :key="business?.businessId" tabindex="-1" class="mx-auto max-w-[88rem] px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom))] outline-none lg:px-3 lg:pt-5 lg:pb-8">
        <UAlert
          v-if="business?.suspendedReason"
          class="mb-6" color="error" variant="subtle" icon="i-lucide-octagon-alert"
          title="BookFlow has suspended this business"
          :description="`Your booking page is offline and you cannot take new bookings. Reason: ${business.suspendedReason}`"
        />
        <slot />
      </main>
    </div>
    <AppTabBar class="lg:hidden" />
    <BookingCreateSlideover v-if="business" :key="business.businessId" v-model:open="newBookingOpen" />
  </div>
</template>
