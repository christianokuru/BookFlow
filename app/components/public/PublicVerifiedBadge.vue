<script setup lang="ts">
/** Says exactly what was checked, so the badge is not taken for a guarantee. */
</script>

<template>
  <UPopover :content="{ align: 'start' }">
    <UButton color="primary" variant="subtle" size="sm" icon="i-lucide-badge-check" label="Verified" class="rounded-full" aria-label="Verified. What does this mean?" />
    <template #content>
      <div class="max-w-72 space-y-1 p-4 text-sm">
        <p class="font-medium text-highlighted">Verified by BookFlow</p>
        <p class="text-muted">We checked an owner's ID and that the business's page belongs to them. This does not guarantee the service, so still pay after it.</p>
      </div>
    </template>
  </UPopover>
</template>
