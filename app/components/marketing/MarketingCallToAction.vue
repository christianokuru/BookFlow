<template>
  <UContainer as="section" class="pb-20 sm:pb-24" aria-labelledby="cta-title">
    <div class="glass glow-primary flex flex-col items-start gap-6 p-8 sm:p-12 lg:flex-row lg:items-center lg:justify-between">
      <div>
        <h2 id="cta-title" class="text-2xl font-semibold tracking-tight text-highlighted sm:text-3xl">Put your open times online today</h2>
        <p class="mt-2 max-w-lg text-muted">Add your services and hours, then send the link to your next customer.</p>
      </div>
      <UButton to="/register" label="Create your booking page" trailing-icon="i-lucide-arrow-right" size="xl" class="min-h-12 shrink-0 px-6" />
    </div>
  </UContainer>
</template>
