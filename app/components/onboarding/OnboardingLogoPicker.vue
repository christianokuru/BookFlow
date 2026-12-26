<script setup lang="ts">
const LOGO_SIZE = 512

defineProps<{ name: string }>()
const logo = defineModel<Blob | null>({ default: null })

const input = useTemplateRef<HTMLInputElement>('input')
const busy = ref(false)
const errorMessage = ref('')
const preview = ref<string>()

watch(logo, (blob) => {
  if (preview.value) URL.revokeObjectURL(preview.value)
  preview.value = blob ? URL.createObjectURL(blob) : undefined
}, { immediate: true })
onBeforeUnmount(() => { if (preview.value) URL.revokeObjectURL(preview.value) })

async function pick(event: Event) {
  const element = event.target as HTMLInputElement
  const file = element.files?.[0]
  // Lets the same file be chosen again after removing it.
  element.value = ''
  if (!file) return
  busy.value = true
  errorMessage.value = ''
  try {
    logo.value = await prepareImage(file, LOGO_SIZE)
  } catch (error) {
    errorMessage.value = (error as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div>
    <div class="flex items-center gap-5">
      <UAvatar :src="preview" :alt="name" class="size-24 rounded-lg border border-default text-2xl" :ui="{ image: 'rounded-lg' }" />
      <div class="space-y-2">
        <UButton color="neutral" variant="subtle" icon="i-lucide-upload" :label="logo ? 'Choose another' : 'Choose image'" :loading="busy" @click="input?.click()" />
        <UButton v-if="logo" color="neutral" variant="ghost" icon="i-lucide-x" label="Remove" @click="() => { logo = null }" />
        <p class="text-xs text-muted">Square images work best. JPG, PNG or WebP.</p>
      </div>
    </div>
    <input ref="input" type="file" accept="image/*" class="hidden" @change="pick">
    <AppFormError :message="errorMessage" class="mt-4" />
  </div>
</template>
