<script setup lang="ts">
defineProps<{ autocomplete: 'current-password' | 'new-password' }>()
const model = defineModel<string>({ default: '' })
const visible = ref(false)
</script>

<template>
  <UInput v-model="model" :type="visible ? 'text' : 'password'" :autocomplete="autocomplete" size="xl" :ui="{ trailing: 'pe-1' }">
    <template #trailing>
      <UButton
        :icon="visible ? 'i-lucide-eye-off' : 'i-lucide-eye'"
        :aria-label="visible ? 'Hide password' : 'Show password'"
        :aria-pressed="visible"
        color="neutral"
        variant="link"
        @click="() => { visible = !visible }"
      />
    </template>
  </UInput>
</template>
