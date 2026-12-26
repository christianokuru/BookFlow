<script setup lang="ts">
const props = defineProps<{ name: string, phone: string | null, email: string | null }>()
const { business } = useBusiness()

const DIAL_CODES: Record<string, string> = { NGN: '234', GHS: '233', KES: '254', ZAR: '27', GBP: '44' }

/** WhatsApp needs the full international number; local ones are completed from the business's country. */
const whatsappUrl = computed(() => {
  if (!props.phone) return undefined
  const digits = props.phone.replace(/\D/g, '')
  const dialCode = DIAL_CODES[business.value?.currency ?? '']
  if (props.phone.startsWith('+') || !digits.startsWith('0')) return `https://wa.me/${digits}`
  return dialCode && `https://wa.me/${dialCode}${digits.slice(1)}`
})
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton v-if="phone" :href="`tel:${phone.replace(/[^+\d]/g, '')}`" external icon="i-lucide-phone" color="neutral" variant="subtle" label="Call" :aria-label="`Call ${name}`" />
    <UButton v-if="whatsappUrl" :href="whatsappUrl" external target="_blank" rel="noopener noreferrer" icon="i-lucide-message-circle" color="success" variant="subtle" label="WhatsApp" :aria-label="`Message ${name} on WhatsApp`" />
    <UButton v-if="email" :href="`mailto:${email}`" external icon="i-lucide-mail" color="neutral" variant="subtle" label="Email" :aria-label="`Email ${name}`" />
  </div>
</template>
