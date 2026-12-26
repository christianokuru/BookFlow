<script setup lang="ts">
/** Appears while a settings form has unsaved changes. Submit the surrounding form to save. */
defineProps<{ dirty: boolean, saving: boolean }>()
defineEmits<{ discard: [] }>()
</script>

<template>
  <Transition enter-from-class="translate-y-3 opacity-0" enter-active-class="transition duration-200" leave-to-class="translate-y-3 opacity-0" leave-active-class="transition duration-150">
    <div v-if="dirty" class="sticky bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-20 flex items-center justify-between gap-3 rounded-2xl border border-accented bg-elevated/95 px-4 py-3 shadow-lg backdrop-blur lg:bottom-4">
      <p class="text-sm text-toned">Unsaved changes</p>
      <div class="flex gap-2">
        <UButton color="neutral" variant="ghost" label="Discard" :disabled="saving" @click="$emit('discard')" />
        <UButton type="submit" label="Save changes" :loading="saving" />
      </div>
    </div>
  </Transition>
</template>
