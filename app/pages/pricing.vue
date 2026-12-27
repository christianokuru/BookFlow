<script setup lang="ts">
import { VERIFICATION_FEE } from '#shared/utils/constants'

const { origin } = useRequestURL()
const description = 'BookFlow plans in naira. Start free with a booking page, then move up when you need more bookings, services or staff.'
useHead({ title: 'Pricing', link: [{ rel: 'canonical', href: `${origin}/pricing` }] })
useSeoMeta({ description, ogTitle: 'BookFlow pricing', ogDescription: description, ogUrl: `${origin}/pricing`, ogImage: `${origin}/icon-512.png`, twitterCard: 'summary' })

const FAQ = [
  { question: 'What happens when I reach my monthly bookings?', answer: 'Existing bookings are not affected. New bookings stop until the next month starts or you move to a bigger plan.' },
  { question: 'How do I upgrade?', answer: 'Create your business on the free plan, then choose a plan on the billing page in your dashboard and pay by card or transfer. You pay for a month, or for a year with two months free. Nothing renews by itself: we email you before your plan ends.' },
  { question: 'What happens if a paid plan ends?', answer: 'Your account goes back to the free limits. Your bookings, customers and payment records stay where they are.' },
  { question: 'What does the Verified badge cost?', answer: `${formatMoney(VERIFICATION_FEE.amountMinor)} once, on any plan. The fee pays for the check, so it is not returned if we cannot verify you. Sending corrections is free.` },
  { question: 'Does BookFlow take a share of my bookings?', answer: 'No. Customers pay you directly and BookFlow takes nothing from it. You only pay for your plan.' }
]
</script>

<template>
  <div>
    <UContainer class="pt-12 pb-16 sm:pt-20">
      <h1 class="text-4xl font-semibold tracking-tight text-highlighted sm:text-5xl">Pricing</h1>
      <p class="mt-4 mb-12 max-w-xl text-lg text-muted">Start free with a working booking page. Move up when you need more bookings, services or people.</p>
      <h2 class="sr-only">Plans</h2>
      <MarketingPlans />
    </UContainer>
    <UContainer as="section" class="grid gap-8 py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" aria-labelledby="faq-title">
      <h2 id="faq-title" class="text-2xl font-semibold tracking-tight text-highlighted">About the plans</h2>
      <MarketingFaq :items="FAQ" />
    </UContainer>
    <MarketingCallToAction />
  </div>
</template>
