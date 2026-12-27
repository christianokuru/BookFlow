<script setup lang="ts">
/** Nobody pays to book. Said where a fake business would ask for money. */
defineProps<{ businessName: string }>()
</script>

<template>
  <div class="flex gap-3 text-sm">
    <UIcon name="i-lucide-shield-check" class="mt-0.5 size-5 shrink-0 text-primary" />
    <div class="min-w-0 space-y-1 break-words">
      <p class="font-medium text-highlighted">Pay after the service</p>
      <p class="text-muted">You pay {{ businessName }} directly. Do not send money before your appointment: BookFlow does not hold payments and cannot get them back.</p>
    </div>
  </div>
</template>
