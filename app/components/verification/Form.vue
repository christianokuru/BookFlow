<script setup lang="ts">
import { verificationInput } from '#shared/schemas/verification'
import type { VerificationDto } from '#shared/types/api'
import { ID_TYPES, ID_TYPE_LABELS, VERIFICATION_PHOTOS, type IdType, type VerificationPhoto } from '#shared/utils/constants'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ verification: VerificationDto }>()
const emit = defineEmits<{ updated: [verification: VerificationDto] }>()

const PHOTOS: Record<VerificationPhoto, { label: string, help: string, icon: string }> = {
  id: { label: 'Photo of your ID', help: 'All four corners in view and every word readable.', icon: 'i-lucide-id-card' },
  selfie: { label: 'Photo of you holding your ID', help: 'Your face and the ID both clear, next to each other.', icon: 'i-lucide-scan-face' }
}
const idTypes = ID_TYPES.map(value => ({ value, label: ID_TYPE_LABELS[value] }))

const { api, business } = useBusiness()
const form = useTemplateRef('form')
const { legalName, idType, registrationNumber, profileUrl } = props.verification
const state = reactive({
  legalName: legalName ?? '', idType: (idType ?? undefined) as IdType | undefined, registrationNumber: registrationNumber ?? '', profileUrl: profileUrl ?? ''
})
const { pending, error, run } = useAction()

/** Only this browser has the picture; the server never sends it back to the owner. */
const previews = reactive<Record<VerificationPhoto, string | null>>({ id: null, selfie: null })
const clearPreview = (kind: VerificationPhoto) => { if (previews[kind]) URL.revokeObjectURL(previews[kind]) }
onBeforeUnmount(() => VERIFICATION_PHOTOS.forEach(clearPreview))

async function upload(kind: VerificationPhoto, image: Blob) {
  const updated = await $fetch<VerificationDto>(`${api.value}/verification/photos/${kind}`, { method: 'PUT', body: image })
  clearPreview(kind)
  previews[kind] = URL.createObjectURL(image)
  emit('updated', updated)
}
const isComplete = computed(() => VERIFICATION_PHOTOS.every(kind => props.verification.photos.includes(kind)))

const submit = () => run(async () => {
  emit('updated', await $fetch<VerificationDto>(`${api.value}/verification`, { method: 'POST', body: state }))
}, { success: 'Details sent', form: form.value })
</script>

<template>
  <UForm ref="form" :schema="verificationInput" :state="state" class="space-y-6" @submit="submit">
    <SettingsActionError :error="error" />
    <div class="grid gap-5 sm:grid-cols-2">
      <UFormField label="Your full name" name="legalName" required help="As it is on your ID.">
        <UInput v-model="state.legalName" autocomplete="name" />
      </UFormField>
      <UFormField label="Type of ID" name="idType" required>
        <USelect v-model="state.idType" :items="idTypes" placeholder="Choose" />
      </UFormField>
    </div>
    <div class="grid gap-5 sm:grid-cols-2">
      <div v-for="kind in VERIFICATION_PHOTOS" :key="kind" class="space-y-2">
        <p class="text-sm font-medium text-default">
          {{ PHOTOS[kind].label }} <span v-if="verification.photos.includes(kind)" class="font-normal text-success">· received</span>
        </p>
        <SettingsImageUpload :image-url="previews[kind]" :label="PHOTOS[kind].label" :max-size="1800" :placeholder-icon="PHOTOS[kind].icon" :upload="image => upload(kind, image)" />
        <p class="text-sm text-muted">{{ PHOTOS[kind].help }}</p>
      </div>
    </div>
    <div class="space-y-3">
      <UFormField label="Link to your business page" name="profileUrl" required help="Instagram, Facebook, TikTok or your website. Put your booking link in its bio first: that proves the page is yours.">
        <UInput v-model="state.profileUrl" type="url" inputmode="url" placeholder="https://instagram.com/yourbusiness" />
      </UFormField>
      <AppShareLink v-if="business" :slug="business.slug" :name="business.name" />
    </div>
    <UFormField label="CAC registration number" name="registrationNumber" hint="Optional" help="Only if your business is registered.">
      <UInput v-model="state.registrationNumber" autocomplete="off" placeholder="BN 1234567" />
    </UFormField>
    <div class="space-y-2">
      <UButton type="submit" label="Send for checking" size="lg" class="min-h-11" :loading="pending" :disabled="!isComplete" />
      <p v-if="!isComplete" class="text-sm text-muted">Add both photos to continue.</p>
    </div>
  </UForm>
</template>
