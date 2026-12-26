<script setup lang="ts">
import { slug as slugSchema } from '#shared/schemas/business'

const model = defineModel<string>({ default: '' })
/** True only while the shown link is known to be free. */
const available = defineModel<boolean>('available', { default: false })
defineEmits<{ edit: [] }>()

const settled = useDebounced(model, 400)
const status = ref<'idle' | 'checking' | 'free' | 'taken' | 'unknown'>('idle')
const reason = ref('')

const problem = computed(() => {
  const parsed = slugSchema.safeParse(model.value)
  return parsed.success ? '' : parsed.error.issues[0]!.message
})

let requestId = 0
async function check() {
  const id = ++requestId
  available.value = false
  if (problem.value) {
    status.value = 'idle'
    return
  }
  status.value = 'checking'
  try {
    const result = await $fetch<{ available: boolean, reason?: string }>('/api/slug-available', { query: { slug: model.value } })
    if (id !== requestId) return
    status.value = result.available ? 'free' : 'taken'
    reason.value = result.reason ?? 'That link is already taken.'
    available.value = result.available
  } catch {
    // Creating the business checks again, so an outage here must not block the form.
    if (id !== requestId) return
    status.value = 'unknown'
    available.value = true
  }
}
watch(settled, check, { immediate: true })
watch(model, () => {
  requestId++
  available.value = false
  status.value = problem.value ? 'idle' : 'checking'
})
defineExpose({ check })
</script>

<template>
  <UFormField label="Booking link" name="slug" :error="problem && model ? problem : status === 'taken' ? reason : undefined" help="Lowercase letters, numbers and hyphens. You can change it later, but shared links will stop working.">
    <UInput
      v-model="model"
      size="xl"
      icon="i-lucide-link"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      :maxlength="60"
      @input="$emit('edit')"
    >
      <template #trailing>
        <UIcon v-if="status === 'checking'" name="i-lucide-loader-circle" class="size-5 animate-spin text-dimmed" />
        <UIcon v-else-if="status === 'free'" name="i-lucide-circle-check" class="size-5 text-success" />
        <UIcon v-else-if="status === 'taken'" name="i-lucide-circle-x" class="size-5 text-error" />
      </template>
    </UInput>
    <p class="sr-only" aria-live="polite">{{ status === 'free' ? 'This link is available' : status === 'checking' ? 'Checking' : '' }}</p>
  </UFormField>
</template>
