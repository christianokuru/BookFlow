<script setup lang="ts">
import { BOOKING_PAYMENTS } from '#shared/utils/features'
import type { Permission } from '#shared/utils/permissions'

definePageMeta({ layout: 'dashboard', middleware: ['auth', 'business'] })
useHead({ title: 'Settings' })
const { can } = useBusiness()

const SECTIONS: { label: string, icon: string, to: string, exact?: boolean, permission: Permission }[] = [
  { label: 'Profile', icon: 'i-lucide-store', to: '/dashboard/settings', exact: true, permission: 'business:update' },
  { label: 'Booking page', icon: 'i-lucide-calendar-check', to: '/dashboard/settings/booking', permission: 'business:update' },
  { label: 'Working hours', icon: 'i-lucide-clock', to: '/dashboard/settings/hours', permission: 'schedule:read' },
  { label: 'Time off', icon: 'i-lucide-calendar-x', to: '/dashboard/settings/time-off', permission: 'schedule:read' },
  ...(BOOKING_PAYMENTS ? [{ label: 'Online payments', icon: 'i-lucide-landmark', to: '/dashboard/settings/payments', permission: 'payouts:read' as const }] : []),
  { label: 'Verified badge', icon: 'i-lucide-badge-check', to: '/dashboard/settings/verification', permission: 'verification:manage' },
  { label: 'Email log', icon: 'i-lucide-mail', to: '/dashboard/settings/emails', permission: 'notifications:read' }
]
const sections = computed(() => SECTIONS.filter(section => can(section.permission)))

// On a phone the sections scroll sideways; keep the current one in view.
const nav = useTemplateRef<HTMLElement>('nav')
const route = useRoute()
const showCurrent = () => nav.value?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
watch(() => route.path, showCurrent, { flush: 'post' })
onMounted(showCurrent)
</script>

<template>
  <div>
    <AppPageHeader title="Settings" description="How your business and its booking page work." />
    <div class="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav ref="nav" aria-label="Settings" class="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 lg:sticky lg:top-20 lg:mx-0 lg:flex-col lg:px-0">
        <UButton
          v-for="section in sections"
          :key="section.to"
          :to="section.to"
          :exact="section.exact"
          :label="section.label"
          :icon="section.icon"
          color="neutral"
          variant="ghost"
          active-color="primary"
          active-variant="subtle"
          class="shrink-0"
          :aria-current="route.path === section.to ? 'page' : undefined"
        />
      </nav>
      <div class="min-w-0 max-w-3xl">
        <NuxtPage />
      </div>
    </div>
  </div>
</template>
