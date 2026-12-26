<script setup lang="ts">
import type { BankDto, PayoutAccountDto } from '#shared/types/api'
import { bankAccountInput } from '#shared/schemas/payment'
import { useAction } from '~/composables/useAction'

/** Two steps: enter the account, then confirm the name the bank has for it. */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ saved: [payout: PayoutAccountDto] }>()

const { api } = useBusiness()
const { data: banks, error: banksError, execute: loadBanks } = useFetch<BankDto[]>(() => `${api.value}/payout-account/banks`, { immediate: false, watch: false })
const form = useTemplateRef('form')
const { pending, error, run, clearError } = useAction()
const state = reactive({ bankCode: undefined as string | undefined, accountNumber: '' })
const accountName = ref<string | null>(null)

watch(open, (isOpen) => {
  if (!isOpen) return
  clearError()
  accountName.value = null
  Object.assign(state, { bankCode: undefined, accountNumber: '' })
  if (!banks.value) loadBanks()
})
// A name belongs to the account it was looked up for.
watch(state, () => { accountName.value = null })

const lookUp = () => run(async () => {
  accountName.value = (await $fetch<{ accountName: string }>(`${api.value}/payout-account/resolve`, { method: 'POST', body: state })).accountName
}, { form: form.value })

const save = () => run(async () => {
  emit('saved', await $fetch<PayoutAccountDto>(`${api.value}/payout-account`, { method: 'PUT', body: state }))
  open.value = false
}, { success: 'Bank account connected', form: form.value })
</script>

<template>
  <USlideover v-model:open="open" title="Bank account" description="Where your customers' online payments are sent." :dismissible="!pending" :ui="{ footer: 'justify-end' }">
    <template #body>
      <AppErrorState v-if="banksError" :message="toApiError(banksError).message" @retry="loadBanks()" />
      <UForm v-else id="payout-form" ref="form" :schema="bankAccountInput" :state="state" class="space-y-5" @submit="accountName ? save() : lookUp()">
        <SettingsActionError :error="error" />
        <UFormField label="Bank" name="bankCode" required>
          <USelectMenu v-model="state.bankCode" :aria-label="`Bank: ${banks?.find(bank => bank.code === state.bankCode)?.name ?? 'not chosen'}`" :items="banks ?? []" value-key="code" label-key="name" :loading="!banks" placeholder="Choose your bank" :search-input="{ placeholder: 'Search banks' }" />
        </UFormField>
        <UFormField label="Account number" name="accountNumber" required>
          <UInput v-model="state.accountNumber" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="0123456789" />
        </UFormField>
        <div v-if="accountName" class="rounded-xl border border-primary/40 bg-primary/10 p-4" role="status">
          <p class="text-sm text-toned">Is this your account?</p>
          <p class="mt-0.5 font-semibold break-words text-highlighted">{{ accountName }}</p>
        </div>
      </UForm>
    </template>
    <template #footer>
      <UButton color="neutral" variant="ghost" label="Cancel" :disabled="pending" @click="() => { open = false }" />
      <UButton type="submit" form="payout-form" :label="accountName ? 'Yes, use this account' : 'Check account'" :loading="pending" :disabled="!banks" />
    </template>
  </USlideover>
</template>
