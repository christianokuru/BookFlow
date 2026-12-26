<script setup lang="ts">
const props = defineProps<{
  business: { name: string, phone: string | null, email: string, address: string | null, city: string | null, timezone: string }
  /** Prefilled WhatsApp text. Must never contain a private booking link. */
  message: string
}>()

const links = computed(() => {
  const { phone, email, timezone } = props.business
  const whatsapp = whatsappChatUrl(phone, timezone, props.message)
  const directions = directionsUrl(props.business)
  return [
    whatsapp && { icon: 'i-lucide-message-circle', label: 'WhatsApp', value: 'Send a message', href: whatsapp },
    phone && { icon: 'i-lucide-phone', label: 'Call', value: phone, href: phoneUrl(phone, timezone) },
    { icon: 'i-lucide-mail', label: 'Email', value: email, href: `mailto:${email}` },
    directions && { icon: 'i-lucide-map-pin', label: 'Directions', value: joinAddress(props.business), href: directions }
  ].filter(link => !!link)
})
</script>

<template>
  <ul class="-mx-2">
    <li v-for="link in links" :key="link.label">
      <a
        :href="link.href"
        :target="link.href.startsWith('http') ? '_blank' : undefined"
        rel="noopener noreferrer"
        class="group flex min-h-13 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-elevated/60 focus-visible:outline-2 focus-visible:outline-primary"
      >
        <span class="grid size-9 shrink-0 place-items-center rounded-lg border border-default bg-elevated/60">
          <UIcon :name="link.icon" class="size-4.5 text-primary" />
        </span>
        <span class="min-w-0">
          <span class="block text-xs text-muted">{{ link.label }}</span>
          <span class="block break-words text-sm text-highlighted">{{ link.value }}</span>
        </span>
      </a>
    </li>
  </ul>
</template>
