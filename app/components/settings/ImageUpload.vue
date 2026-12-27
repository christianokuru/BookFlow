<script setup lang="ts">
/** Picks an image, shrinks it in the browser and hands the result to `upload`. */
const props = defineProps<{
  imageUrl: string | null
  label: string
  maxSize: number
  upload: (image: Blob) => Promise<unknown>
  /** Without it the image can only be replaced. */
  remove?: () => Promise<unknown>
  placeholderIcon: string
}>()

const input = useTemplateRef<HTMLInputElement>('input')
const busy = ref(false)
const failure = ref<string | null>(null)

async function attempt(action: () => Promise<unknown>) {
  busy.value = true
  failure.value = null
  try {
    await action()
  } catch (error) {
    failure.value = toApiError(error).message
  } finally {
    busy.value = false
  }
}

async function onPick(event: Event) {
  const picker = event.target as HTMLInputElement
  const file = picker.files?.[0]
  // Cleared so that choosing the same file again still fires a change.
  picker.value = ''
  if (!file) return

  let image: Blob
  try {
    image = await prepareImage(file, props.maxSize)
  } catch (error) {
    failure.value = (error as Error).message
    return
  }
  await attempt(() => props.upload(image))
}
</script>

<template>
  <div class="flex items-center gap-4">
    <div class="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-default bg-elevated/60">
      <img v-if="imageUrl" :src="imageUrl" :alt="`Current ${label.toLowerCase()}`" class="size-full object-cover">
      <UIcon v-else :name="placeholderIcon" class="size-7 text-dimmed" />
    </div>
    <div class="min-w-0 space-y-2">
      <div class="flex flex-wrap gap-2">
        <UButton color="neutral" variant="subtle" icon="i-lucide-upload" :label="imageUrl ? 'Replace' : 'Upload'" :aria-label="`${imageUrl ? 'Replace' : 'Upload'} ${label.toLowerCase()}`" :loading="busy" @click="input?.click()" />
        <UButton v-if="imageUrl && remove" color="neutral" variant="ghost" label="Remove" :aria-label="`Remove ${label.toLowerCase()}`" :disabled="busy" @click="attempt(remove)" />
      </div>
      <p v-if="failure" role="alert" class="text-sm text-error">{{ failure }}</p>
      <p v-else class="text-xs text-muted">JPG, PNG or WebP. Large photos are resized for you.</p>
    </div>
    <input ref="input" type="file" accept="image/*" class="sr-only" tabindex="-1" :aria-label="label" @change="onPick">
  </div>
</template>
