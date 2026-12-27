<script setup lang="ts">
import { BUSINESS_CATEGORY_LABELS } from '#shared/utils/constants'

definePageMeta({
  layout: false,
  // Stray file requests such as /favicon.ico never reach the database.
  validate: route => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(route.params.slug))
})

const slug = String(useRoute().params.slug)
const { business, isMissing, retry } = await usePublicBusiness(slug)
useBrandTheme(() => business.value?.brandColor)
useSmoothScroll()

const { origin } = useRequestURL()
const pageUrl = `${origin}/${slug}`
const subtitle = computed(() => {
  if (!business.value) return ''
  return [BUSINESS_CATEGORY_LABELS[business.value.category], business.value.city].filter(Boolean).join(' · ')
})
const canBook = computed(() => !!business.value?.bookingEnabled && business.value.services.length > 0)
const whatsapp = computed(() => business.value
  && whatsappChatUrl(business.value.phone, business.value.timezone, `Hello ${business.value.name}, I found you on your booking page.`))

if (business.value) {
  const image = business.value.logoUrl ? `${origin}${business.value.logoUrl}` : `${origin}/icon-512.png`
  const title = `${business.value.name} · Book online`
  const description = businessMetaDescription(business.value)
  useHead({
    title,
    titleTemplate: null,
    link: [{ rel: 'canonical', href: pageUrl }],
    script: [{ type: 'application/ld+json', innerHTML: businessJsonLd(business.value, pageUrl) }]
  })
  useSeoMeta({
    description,
    ogTitle: title,
    ogDescription: description,
    ogUrl: pageUrl,
    ogType: 'website',
    ogSiteName: business.value.name,
    ogImage: image,
    ogImageAlt: business.value.name,
    twitterCard: 'summary'
  })
}
</script>

<template>
  <PublicBusinessUnavailable v-if="!business" :missing="isMissing" @retry="retry" />

  <PublicShell v-else :business="business" :powered-by="business.showBranding">
    <section class="flex flex-col gap-5 sm:flex-row sm:items-center">
      <PublicBusinessMark :name="business.name" :logo-url="business.logoUrl" :size="88" />
      <div class="min-w-0 flex-1">
        <h1 class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">{{ business.name }}</h1>
        <p class="mt-1 text-muted">{{ subtitle }}</p>
        <PublicVerifiedBadge v-if="business.verified" class="mt-2" />
      </div>
      <div v-if="canBook || whatsapp" class="flex gap-2">
        <UButton v-if="canBook" :to="`/${slug}/book`" label="Book now" icon="i-lucide-calendar-plus" size="xl" class="min-h-11 flex-1 justify-center sm:flex-none" />
        <UButton
          v-if="whatsapp"
          :to="whatsapp"
          target="_blank"
          rel="noopener noreferrer"
          label="WhatsApp"
          icon="i-lucide-message-circle"
          size="xl"
          color="neutral"
          variant="subtle"
          class="min-h-11 flex-1 justify-center sm:flex-none"
        />
      </div>
    </section>

    <div class="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div class="min-w-0 space-y-8">
        <section v-if="business.description" aria-labelledby="about">
          <h2 id="about" class="sr-only">About</h2>
          <p class="max-w-prose whitespace-pre-line text-toned">{{ business.description }}</p>
        </section>

        <section aria-labelledby="services">
          <h2 id="services" class="mb-4 text-lg font-semibold text-highlighted">Services</h2>
          <PublicAlert
            v-if="!business.bookingEnabled"
            class="mb-4"
            color="warning"
            icon="i-lucide-calendar-off"
            title="Online booking is paused"
            :description="`${business.name} is not taking online bookings right now. You can still get in touch directly.`"
          />
          <ul v-if="business.services.length" class="space-y-3">
            <PublicServiceCard
              v-for="service in business.services"
              :key="service.id"
              :service="service"
              :currency="business.currency"
              :to="canBook ? `/${slug}/book?service=${service.id}` : null"
            />
          </ul>
          <div v-else class="glass">
            <AppEmptyState icon="i-lucide-clipboard-list" title="No services listed yet" :description="`Contact ${business.name} to ask what they offer.`" />
          </div>
        </section>

        <section v-if="business.cancellationPolicy" aria-labelledby="policy">
          <h2 id="policy" class="mb-2 text-lg font-semibold text-highlighted">Cancellation policy</h2>
          <p class="max-w-prose whitespace-pre-line text-sm text-muted">{{ business.cancellationPolicy }}</p>
        </section>
      </div>

      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        <AppPanel title="Contact">
          <PublicContactLinks :business="business" :message="`Hello ${business.name}, I found you on your booking page.`" />
        </AppPanel>
        <AppPanel title="Opening hours">
          <PublicOpeningHours :hours="business.hours" :timezone="business.timezone" />
        </AppPanel>
      </div>
    </div>
  </PublicShell>
</template>
