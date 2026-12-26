<script setup lang="ts">
/** Shown when a business page cannot be displayed: wrong address, or a temporary failure. */
defineProps<{ missing: boolean }>()
defineEmits<{ retry: [] }>()

useHead({ title: 'Page unavailable' })
useSeoMeta({ robots: 'noindex' })
</script>

<template>
  <PublicShell>
    <PublicNotice
      v-if="missing"
      icon="i-lucide-search-x"
      title="No business at this address"
      description="Check the link for typing mistakes, or ask the business to send it to you again."
    >
      <UButton to="/" label="About BookFlow" color="neutral" variant="subtle" />
    </PublicNotice>
    <PublicNotice
      v-else
      icon="i-lucide-cloud-off"
      title="This page did not load"
      description="It is a problem on our side or with the connection. Please try again."
    >
      <UButton label="Try again" icon="i-lucide-refresh-cw" @click="$emit('retry')" />
    </PublicNotice>
  </PublicShell>
</template>
