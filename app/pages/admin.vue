<script setup lang="ts">
/** For the people who run BookFlow. The API enforces that; this only spares others an empty page. */
definePageMeta({
  layout: 'admin',
  middleware: ['auth', () => {
    if (!useMe().me.value?.isOperator) return navigateTo('/dashboard')
  }]
})
useHead({ titleTemplate: '%s · BookFlow admin', meta: [{ name: 'robots', content: 'noindex' }] })
</script>

<template>
  <NuxtPage />
</template>
