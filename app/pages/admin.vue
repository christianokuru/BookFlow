<script setup lang="ts">
import type { VerificationReviewDto } from '#shared/types/api'

/** For the people who run BookFlow. The API enforces that; this only spares others an empty page. */
definePageMeta({
  middleware: ['auth', () => {
    if (!useMe().me.value?.isOperator) return navigateTo('/dashboard')
  }]
})
useHead({ title: 'Verifications', meta: [{ name: 'robots', content: 'noindex' }] })

const { data: reviews, error, refresh } = useFetch<VerificationReviewDto[]>('/api/admin/verifications')
const waiting = computed(() => reviews.value?.filter(review => review.status === 'submitted') ?? [])
const decided = computed(() => reviews.value?.filter(review => review.status !== 'submitted') ?? [])
</script>

<template>
  <UContainer class="max-w-4xl py-10">
    <AppPageHeader title="Verifications" description="Businesses that have paid and sent their details, oldest first." />
    <AppPanel v-if="error"><AppErrorState :message="toApiError(error).message" @retry="refresh()" /></AppPanel>
    <USkeleton v-else-if="!reviews" class="h-72 rounded-2xl" />
    <div v-else class="space-y-10">
      <AppPanel v-if="!waiting.length"><AppEmptyState icon="i-lucide-badge-check" title="Nothing to review" description="You get an email when a business sends its details." /></AppPanel>
      <ul v-else class="space-y-6">
        <li v-for="review in waiting" :key="review.businessId"><VerificationReview :review="review" @decided="reviews = $event" @stale="refresh()" /></li>
      </ul>
      <section v-if="decided.length" aria-labelledby="decided">
        <h2 id="decided" class="mb-4 text-lg font-semibold text-highlighted">Decided</h2>
        <ul class="space-y-4">
          <li v-for="review in decided" :key="review.businessId"><VerificationReview :review="review" @decided="reviews = $event" @stale="refresh()" /></li>
        </ul>
      </section>
    </div>
  </UContainer>
</template>
