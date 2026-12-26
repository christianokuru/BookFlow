<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

const { businesses, business, selectBusiness } = useBusiness()

const items = computed<DropdownMenuItem[][]>(() => [
  businesses.value.map(b => ({
    label: b.name,
    avatar: { src: b.logoUrl ?? undefined, alt: b.name },
    type: 'checkbox' as const,
    checked: b.businessId === business.value?.businessId,
    onSelect: () => {
      selectBusiness(b.businessId)
      // Records in the URL belong to the previous business.
      return navigateTo('/dashboard')
    }
  })),
  [{ label: 'Add business', icon: 'i-lucide-plus', to: '/onboarding' }]
])
</script>

<template>
  <UDropdownMenu v-if="business" :items="items" :content="{ align: 'start' }" :ui="{ content: 'w-64' }">
    <UButton
      color="neutral"
      variant="ghost"
      trailing-icon="i-lucide-chevrons-up-down"
      class="min-w-0"
      :aria-label="`${business.name}. Switch business`"
      :ui="{ trailingIcon: 'size-4 text-dimmed' }"
    >
      <UAvatar :src="business.logoUrl ?? undefined" :alt="business.name" size="xs" />
      <span class="max-w-32 truncate text-highlighted sm:max-w-52">{{ business.name }}</span>
    </UButton>
  </UDropdownMenu>
</template>
