<script setup lang="ts">
import { slug as slugSchema } from '#shared/schemas/business'

/** Booking link input that checks, while typing, whether the link is free. */
const props = defineProps<{ current: string }>()
const slug = defineModel<string>({ required: true })
const { host } = useRequestURL()

type Check = { state: 'idle' | 'checking' | 'available' } | { state: 'taken', reason: string }
const check = ref<Check>({ state: 'idle' })
let timer: ReturnType<typeof setTimeout> | undefined

watch(slug, (value) => {
  clearTimeout(timer)
  const parsed = slugSchema.safeParse(value)
  // Malformed links are reported by the form's own validation.
  if (!parsed.success || parsed.data === props.current) {
    check.value = { state: 'idle' }
    return
  }
  check.value = { state: 'checking' }
  timer = setTimeout(async () => {
    const result = await $fetch<{ available: boolean, reason?: string }>('/api/slug-available', { query: { slug: parsed.data } }).catch(() => null)
    if (slug.value !== value) return
    if (!result) check.value = { state: 'idle' }
    else check.value = result.available ? { state: 'available' } : { state: 'taken', reason: result.reason ?? 'That link is taken.' }
  }, 350)
})
onScopeDispose(() => clearTimeout(timer))
</script>

<template>
  <UFormField label="Booking link" name="slug" required>
    <UInput v-model="slug" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="60" :loading="check.state === 'checking'" trailing-icon="i-lucide-link" />
    <template #help>
      <span aria-live="polite">
        <span v-if="check.state === 'available'" class="text-success">This link is available. Your old link keeps working and leads here.</span>
        <span v-else-if="check.state === 'taken'" class="text-error">{{ check.reason }}</span>
        <span v-else class="break-all">{{ host }}/{{ slug }}</span>
      </span>
    </template>
  </UFormField>
</template>
