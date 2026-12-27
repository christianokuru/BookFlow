<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

const { me } = useMe()
const { can, business } = useBusiness()
const { isAdmin } = useNavigation()
const signOut = useSignOut()
const colorMode = useColorMode()

const items = computed<DropdownMenuItem[][]>(() => [
  [{ label: me.value?.user.name, slot: 'account', type: 'label' }],
  [
    ...(can('business:update') && !isAdmin.value ? [{ label: 'Settings', icon: 'i-lucide-settings', to: '/dashboard/settings' }] : []),
    ...(me.value?.isOperator && !isAdmin.value ? [{ label: 'BookFlow admin', icon: 'i-lucide-shield-check', to: '/admin' }] : []),
    ...(isAdmin.value && business.value ? [{ label: business.value.name, icon: 'i-lucide-store', to: '/dashboard' }] : []),
    ...(can('billing:read') && !isAdmin.value ? [{ label: 'Billing', icon: 'i-lucide-credit-card', to: '/dashboard/billing' }] : []),
    {
      label: colorMode.value === 'dark' ? 'Light mode' : 'Dark mode',
      icon: colorMode.value === 'dark' ? 'i-lucide-sun' : 'i-lucide-moon',
      onSelect: () => { colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark' }
    }
  ],
  [{ label: 'Sign out', icon: 'i-lucide-log-out', onSelect: () => { signOut() } }]
])
</script>

<template>
  <UDropdownMenu v-if="me" :items="items" :content="{ align: 'end' }" :ui="{ content: 'w-60' }">
    <UButton color="neutral" variant="ghost" class="rounded-full p-1" aria-label="Your account">
      <UAvatar :src="me.user.image ?? undefined" :alt="me.user.name" size="sm" />
    </UButton>
    <template #account>
      <div class="min-w-0 text-start">
        <p class="truncate font-medium text-highlighted">{{ me.user.name }}</p>
        <p class="truncate text-xs font-normal text-muted">{{ me.user.email }}</p>
      </div>
    </template>
  </UDropdownMenu>
</template>
