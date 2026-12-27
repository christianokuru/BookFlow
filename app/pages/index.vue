<script setup lang="ts">
import { VERIFICATION_FEE } from '#shared/utils/constants'

const { origin } = useRequestURL()
const title = 'BookFlow · Online booking for service businesses'
const description = 'A booking page for makeup artists, barbers, photographers, cleaners and tutors in Nigeria. Share one link, show your prices and open times, and stop double bookings.'
useHead({ title, titleTemplate: null, link: [{ rel: 'canonical', href: origin }] })
useSeoMeta({ description, ogTitle: title, ogDescription: description, ogType: 'website', ogUrl: origin, ogImage: `${origin}/icon-512.png`, twitterCard: 'summary' })

const TRADES = [
  { icon: 'i-lucide-brush', name: 'Makeup and beauty', example: 'Early bridal mornings, with the price shown before anyone books.' },
  { icon: 'i-lucide-scissors', name: 'Barbers and stylists', example: '30-minute cuts, two chairs, a separate calendar for each.' },
  { icon: 'i-lucide-camera', name: 'Photographers', example: 'Three-hour shoots with an hour kept free for travel.' },
  { icon: 'i-lucide-spray-can', name: 'Cleaning', example: 'Morning and afternoon visits, two days\' notice required.' },
  { icon: 'i-lucide-book-open', name: 'Tutors and trainers', example: 'One-hour sessions after school, with exam weeks blocked out.' }
]
const STEPS = [
  { title: 'Set up your page', text: 'Add your services, prices and opening hours. You get a short link with your business name.' },
  { title: 'Share the link', text: 'Put it in your Instagram bio, WhatsApp profile or status. Customers need no app and no account.' },
  { title: 'Confirm and get to work', text: 'Approve each request yourself, or have bookings confirmed on the spot.' }
]
const FAQ = [
  { question: 'Can customers pay me through BookFlow?', answer: 'No. Booking is free, which makes it easier for new customers to trust you. They pay you directly after the service, by cash, transfer or POS. Record it and the balance updates.' },
  { question: 'Can I prove that my business is real?', answer: `Yes. For a one-time ${formatMoney(VERIFICATION_FEE.amountMinor)} we check your ID and that your business page is yours. If all is well, a Verified badge appears on your booking page and on every booking.` },
  { question: 'Do customers need to create an account?', answer: 'No. They give their name, phone number and email, and get a private link where they can see, move or cancel their booking.' },
  { question: 'Does BookFlow send WhatsApp messages?', answer: 'No. Automatic messages go by email. Your page has a WhatsApp button so customers can reach you, and you can share your booking link in any chat.' },
  { question: 'Can I approve bookings before they are confirmed?', answer: 'Yes. New bookings wait for your approval by default, and the time is held in the meantime. You can turn on automatic confirmation instead.' },
  { question: 'Does it work on my phone?', answer: 'Yes. BookFlow runs in the browser on any recent phone, and you can add it to your home screen like an app.' },
  { question: 'Is the free plan a trial?', answer: 'No, it does not run out. It has monthly limits, which you can see in the plans above, and you can move to a bigger plan at any time.' }
]
</script>

<template>
  <div>
    <UContainer as="section" class="grid items-center gap-12 pt-12 pb-20 sm:pt-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20 lg:pb-28">
      <div>
        <h1 class="text-4xl leading-[1.08] font-semibold tracking-tight text-highlighted sm:text-5xl xl:text-6xl">
          Take bookings while your hands are busy
        </h1>
        <p class="mt-5 max-w-lg text-lg text-muted">
          BookFlow gives your business a page with your services, prices and open times. Customers pick a slot from WhatsApp or Instagram, and nobody gets booked twice.
        </p>
        <div class="mt-8 flex flex-col gap-3 sm:flex-row">
          <UButton to="/register" label="Create your booking page" trailing-icon="i-lucide-arrow-right" size="xl" class="min-h-12 justify-center px-6" />
          <UButton to="/#how-it-works" label="How it works" color="neutral" variant="subtle" size="xl" class="min-h-12 justify-center px-6" />
        </div>
        <p class="mt-4 text-sm text-muted">Free to start. No card needed.</p>
      </div>
      <MarketingHeroVisual />
    </UContainer>

    <section class="border-y border-default bg-default/40" aria-labelledby="trades">
      <UContainer class="py-14 sm:py-16">
        <h2 id="trades" class="text-2xl font-semibold tracking-tight text-highlighted">Set up the way your work runs</h2>
        <ul class="mt-8 grid gap-x-8 gap-y-7 sm:grid-cols-2 lg:grid-cols-5">
          <li v-for="trade in TRADES" :key="trade.name">
            <UIcon :name="trade.icon" class="size-6 text-secondary" />
            <h3 class="mt-3 font-medium text-highlighted">{{ trade.name }}</h3>
            <p class="mt-1 text-sm text-muted">{{ trade.example }}</p>
          </li>
        </ul>
      </UContainer>
    </section>

    <UContainer id="how-it-works" as="section" class="scroll-mt-20 py-20 sm:py-24" aria-labelledby="how-title">
      <h2 id="how-title" class="text-3xl font-semibold tracking-tight text-highlighted">From sign-up to first booking</h2>
      <ol class="mt-10 grid gap-8 md:grid-cols-3">
        <li v-for="(item, index) in STEPS" :key="item.title" class="border-t border-accented pt-5">
          <span class="text-sm font-medium text-primary tabular-nums">Step {{ index + 1 }}</span>
          <h3 class="mt-2 text-lg font-semibold text-highlighted">{{ item.title }}</h3>
          <p class="mt-2 text-muted">{{ item.text }}</p>
        </li>
      </ol>
    </UContainer>

    <UContainer id="features" as="section" class="scroll-mt-20 pb-20 sm:pb-24" aria-labelledby="features-title">
      <h2 id="features-title" class="mb-10 max-w-xl text-3xl font-semibold tracking-tight text-highlighted">The parts of the job that eat your evenings</h2>
      <MarketingFeatures />
    </UContainer>

    <section id="pricing" class="scroll-mt-20 border-y border-default bg-default/40" aria-labelledby="pricing-title">
      <UContainer class="py-20 sm:py-24">
        <h2 id="pricing-title" class="text-3xl font-semibold tracking-tight text-highlighted">Pricing</h2>
        <p class="mt-3 mb-10 max-w-xl text-muted">Start free and move up when your calendar needs more room.</p>
        <MarketingPlans />
      </UContainer>
    </section>

    <UContainer id="faq" as="section" class="grid scroll-mt-20 gap-8 py-20 sm:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]" aria-labelledby="faq-title">
      <h2 id="faq-title" class="text-3xl font-semibold tracking-tight text-highlighted">Questions</h2>
      <MarketingFaq :items="FAQ" />
    </UContainer>

    <MarketingCallToAction />
  </div>
</template>
