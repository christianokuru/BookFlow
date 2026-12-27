<script setup lang="ts">
import type { VerificationReviewDto } from '#shared/types/api'
import { BUSINESS_CATEGORY_LABELS, ID_TYPE_LABELS, type VerificationPhoto } from '#shared/utils/constants'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ review: VerificationReviewDto }>()
const emit = defineEmits<{ decided: [reviews: VerificationReviewDto[]], stale: [] }>()

type Decision = 'approve' | 'return' | 'refuse'
const PHOTO_LABELS: Record<VerificationPhoto, string> = { id: 'ID', selfie: 'Holding the ID' }
const CHECKS = [
  'The name matches the ID, and the ID has not expired or been edited.',
  'The face in both photos is the same person.',
  'The page is active, fits this business and has its BookFlow link in the bio.',
  'If a CAC number is given, it belongs to this business.'
]
const DIALOGS: Record<Decision, { title: string, label: string, color: 'success' | 'warning' | 'error', help?: string }> = {
  approve: { title: 'Give the badge?', label: 'Approve', color: 'success' },
  return: { title: 'Ask for more details?', label: 'Ask again', color: 'warning', help: 'Say what is missing. The owner sees this and can send everything again without paying.' },
  refuse: { title: 'Refuse this business?', label: 'Refuse', color: 'error', help: 'Say why. The owner sees this and cannot apply again unless you reopen it.' }
}

const isWaiting = computed(() => props.review.status === 'submitted')
const day = (iso: string) => formatInZone(iso, 'Africa/Lagos', { day: 'numeric', month: 'short', year: 'numeric' })
const photoUrl = (kind: VerificationPhoto) => `/api/admin/verifications/${props.review.businessId}/photos/${kind}`
const facts = computed(() => {
  const { review } = props
  return [
    { label: 'Name on ID', value: review.legalName },
    { label: 'Type of ID', value: review.idType && ID_TYPE_LABELS[review.idType] },
    { label: 'CAC number', value: review.registrationNumber ?? 'Not given' },
    { label: 'Account', value: review.submittedBy ? `${review.submittedBy.name}, ${review.submittedBy.email}` : 'Deleted' },
    { label: 'Business', value: [BUSINESS_CATEGORY_LABELS[review.category], review.city, review.phone, review.email].filter(Boolean).join(' · ') },
    { label: 'On BookFlow since', value: day(review.businessCreatedAt) },
    ...(review.decidedAt ? [{ label: 'Decided', value: day(review.decidedAt) }] : []),
    ...(review.note ? [{ label: 'Your note', value: review.note }] : [])
  ]
})

const decision = ref<Decision | null>(null)
const note = ref('')
const open = computed({ get: () => !!decision.value, set: (isOpen) => { if (!isOpen) decision.value = null } })
const { pending, error, run, clearError } = useAction()
function ask(next: Decision) {
  clearError()
  note.value = ''
  decision.value = next
}
async function confirm() {
  const { businessId, submittedAt } = props.review
  await run(async () => {
    const reviews = await $fetch<VerificationReviewDto[]>(`/api/admin/verifications/${businessId}/decision`, {
      method: 'POST', body: { decision: decision.value, note: note.value, submittedAt }
    })
    decision.value = null
    emit('decided', reviews)
  }, { success: 'Saved. The owner gets an email.' })
  if (error.value?.code === 'CONFLICT') emit('stale')
}
</script>

<template>
  <AppPanel :title="review.businessName" :description="isWaiting ? `Sent ${day(review.submittedAt)}` : undefined">
    <template v-if="!isWaiting" #actions>
      <UBadge :label="review.status === 'approved' ? 'Approved' : 'Refused'" :color="review.status === 'approved' ? 'success' : 'error'" variant="subtle" class="rounded-full" />
    </template>
    <UAlert v-if="review.currentName !== review.businessName" class="mb-4" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :title="`Now called ${review.currentName}`" description="The badge only shows under the name that was checked." />
    <div v-if="review.photos.length" class="mb-5 grid gap-4 sm:grid-cols-2">
      <a v-for="kind in review.photos" :key="kind" :href="photoUrl(kind)" target="_blank" rel="noopener" class="block rounded-xl border border-default bg-elevated/60 p-2 focus-visible:outline-2 focus-visible:outline-primary">
        <img :src="photoUrl(kind)" :alt="PHOTO_LABELS[kind]" class="h-64 w-full rounded-lg object-contain">
        <span class="mt-2 block text-center text-sm text-muted">{{ PHOTO_LABELS[kind] }}</span>
      </a>
    </div>
    <dl class="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      <div v-for="fact in facts" :key="fact.label" class="min-w-0">
        <dt class="text-muted">{{ fact.label }}</dt>
        <dd class="break-words text-highlighted">{{ fact.value }}</dd>
      </div>
    </dl>
    <div class="mt-4 flex flex-wrap gap-2">
      <UButton v-if="review.profileUrl" :to="review.profileUrl" external target="_blank" rel="noopener noreferrer" color="neutral" variant="subtle" icon="i-lucide-external-link" label="Their page" />
      <UButton :to="`/${review.slug}`" target="_blank" color="neutral" variant="subtle" icon="i-lucide-calendar" label="Booking page" />
    </div>
    <ul v-if="isWaiting" class="mt-5 space-y-2 border-t border-default pt-5 text-sm text-toned">
      <li v-for="check in CHECKS" :key="check" class="flex gap-2.5"><UIcon name="i-lucide-search-check" class="mt-0.5 size-4 shrink-0 text-primary" /> {{ check }}</li>
    </ul>
    <div class="mt-5 flex flex-wrap gap-2">
      <UButton v-if="isWaiting" color="success" label="Approve" icon="i-lucide-badge-check" @click="ask('approve')" />
      <UButton v-if="isWaiting || review.status === 'refused'" color="neutral" variant="subtle" :label="isWaiting ? 'Ask again' : 'Reopen'" @click="ask('return')" />
      <UButton v-if="review.status !== 'refused'" color="error" variant="subtle" :label="isWaiting ? 'Refuse' : 'Take badge away'" @click="ask('refuse')" />
    </div>

    <AppConfirmModal
      v-model:open="open"
      :title="decision ? DIALOGS[decision].title : ''"
      :description="isWaiting ? 'The photos are deleted when you confirm.' : undefined"
      :confirm-label="decision ? DIALOGS[decision].label : ''"
      :color="decision ? DIALOGS[decision].color : undefined"
      :loading="pending"
      @confirm="confirm"
    >
      <div class="space-y-4">
        <SettingsActionError :error="error" />
        <UFormField v-if="decision && decision !== 'approve'" label="Message to the owner" :help="DIALOGS[decision].help" required>
          <UTextarea v-model="note" :rows="3" :maxlength="500" class="w-full" />
        </UFormField>
      </div>
    </AppConfirmModal>
  </AppPanel>
</template>
