<script setup lang="ts">
const props = defineProps<{ title: string, summary: string, updated: string, sections: { heading: string, paragraphs: string[], list?: string[] }[] }>()

const { origin } = useRequestURL()
useHead({ title: props.title, link: [{ rel: 'canonical', href: `${origin}${useRoute().path}` }] })
useSeoMeta({ description: props.summary })
</script>

<template>
  <UContainer class="py-12 sm:py-20">
    <article class="mx-auto max-w-2xl">
      <h1 class="text-3xl font-semibold tracking-tight text-highlighted sm:text-4xl">{{ title }}</h1>
      <p class="mt-3 text-sm text-muted">Last updated {{ updated }}</p>
      <PublicAlert
        class="mt-6"
        color="warning"
        icon="i-lucide-file-pen-line"
        title="Template for review"
        description="This text describes how the software works. The operator of this site must review it, add their legal name and contact details, and take legal advice before launch."
      />
      <p class="mt-8 text-lg text-toned">{{ summary }}</p>
      <section v-for="section in sections" :key="section.heading" class="mt-10">
        <h2 class="text-xl font-semibold text-highlighted">{{ section.heading }}</h2>
        <p v-for="paragraph in section.paragraphs" :key="paragraph" class="mt-3 leading-relaxed text-toned">{{ paragraph }}</p>
        <ul v-if="section.list" class="mt-3 list-disc space-y-2 ps-5 text-toned marker:text-dimmed">
          <li v-for="item in section.list" :key="item">{{ item }}</li>
        </ul>
      </section>
    </article>
  </UContainer>
</template>
