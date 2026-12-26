<script setup lang="ts">
const colorMode = useColorMode()
const isDark = computed(() => colorMode.value === 'dark')
</script>

<template>
  <ClientOnly>
    <UButton
      :icon="isDark ? 'i-lucide-sun' : 'i-lucide-moon'"
      :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
      color="neutral"
      variant="ghost"
      @click="() => { colorMode.preference = isDark ? 'light' : 'dark' }"
    />
    <template #fallback><span class="size-9" /></template>
  </ClientOnly>
</template>
