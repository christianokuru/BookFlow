<script setup lang="ts">
import type { VendorDetailDto } from '#shared/types/api'
import { PLAN_IDS, type PlanId } from '#shared/utils/constants'
import { planPrice, YEAR_PAID_MONTHS } from '#shared/utils/plans'
import { useAction } from '~/composables/useAction'

const props = defineProps<{ vendor: VendorDetailDto }>()
const emit = defineEmits<{ updated: [vendor: VendorDetailDto] }>()

type Dialog = 'suspend' | 'reinstate' | 'plan'
const { data: plans } = useFetch('/api/plans')
const planItems = computed(() => PLAN_IDS.map(value => ({ value, label: plans.value?.find(plan => plan.id === value)?.name ?? value })))
const MONTHS = [1, 2, 3, 6, 12].map(value => ({ value, label: value === 1 ? '1 month' : value === 12 ? `1 year, for the price of ${YEAR_PAID_MONTHS} months` : `${value} months` }))
const PAYMENTS = [{ value: 'gift' as const, label: 'Free of charge' }, { value: 'transfer' as const, label: 'Paid by transfer' }]

const dialog = ref<Dialog | null>(null)
const open = computed({ get: () => !!dialog.value, set: (isOpen) => { if (!isOpen) dialog.value = null } })
const { pending, error, run, clearError } = useAction()
const reason = ref('')
const plan = reactive({ planId: 'starter' as PlanId, months: 1, payment: 'gift' as 'gift' | 'transfer', reference: '' })
const price = computed(() => {
  const chosen = plans.value?.find(({ id }) => id === plan.planId)
  return chosen ? formatMoney(planPrice(chosen.priceMinor, plan.months), chosen.currency) : ''
})

function ask(next: Dialog) {
  clearError()
  reason.value = ''
  Object.assign(plan, { planId: props.vendor.planId === 'free' ? 'starter' : props.vendor.planId, months: 1, payment: 'gift', reference: '' })
  dialog.value = next
}
const TEXT: Record<Dialog, { title: string, description: string, label: string, color: 'primary' | 'error' | 'success' }> = {
  suspend: { title: 'Suspend this vendor?', description: 'Their booking page goes offline at once and nobody can book. Customers who already have a booking are warned on their booking page. You can undo this at any time.', label: 'Suspend', color: 'error' },
  reinstate: { title: 'Lift the suspension?', description: 'Their booking page comes back online and customers can book again.', label: 'Bring back online', color: 'success' },
  plan: { title: 'Change plan', description: 'The owner gets an email about it.', label: 'Save plan', color: 'primary' }
}

async function confirm() {
  const url = `/api/admin/businesses/${props.vendor.id}`
  const requests: Record<Dialog, () => Promise<VendorDetailDto>> = {
    suspend: () => $fetch(`${url}/suspension`, { method: 'POST', body: { reason: reason.value } }),
    reinstate: () => $fetch(`${url}/suspension`, { method: 'DELETE' }),
    plan: () => $fetch(`${url}/plan`, { method: 'POST', body: plan })
  }
  await run(async () => {
    const updated = await requests[dialog.value!]()
    dialog.value = null
    emit('updated', updated)
  }, { success: 'Saved. The owner gets an email.' })
}
</script>

<template>
  <div class="flex flex-wrap gap-2">
    <UButton label="Change plan" icon="i-lucide-gem" color="neutral" variant="subtle" @click="ask('plan')" />
    <UButton v-if="vendor.suspended" label="Lift suspension" icon="i-lucide-circle-check" color="success" variant="subtle" @click="ask('reinstate')" />
    <UButton v-else label="Suspend" icon="i-lucide-octagon-alert" color="error" variant="subtle" @click="ask('suspend')" />

    <AppConfirmModal v-model:open="open" :title="dialog ? TEXT[dialog].title : ''" :description="dialog ? TEXT[dialog].description : undefined" :confirm-label="dialog ? TEXT[dialog].label : ''" :color="dialog ? TEXT[dialog].color : undefined" :loading="pending" @confirm="confirm">
      <div class="space-y-4">
        <SettingsActionError :error="error" />
        <UFormField v-if="dialog === 'suspend'" label="Reason" help="The vendor sees this in the email and on their dashboard." required>
          <UTextarea v-model="reason" :rows="3" :maxlength="500" class="w-full" placeholder="Customers told us they paid and nobody came." />
        </UFormField>
        <template v-else-if="dialog === 'plan'">
          <UFormField label="Plan"><USelect v-model="plan.planId" :items="planItems" class="w-full" /></UFormField>
          <p v-if="plan.planId === 'free'" class="text-sm text-warning">This ends their paid plan now. Time they have left is lost.</p>
          <template v-else>
            <UFormField label="For how long"><USelect v-model="plan.months" :items="MONTHS" class="w-full" /></UFormField>
            <UFormField label="Payment"><USelect v-model="plan.payment" :items="PAYMENTS" class="w-full" /></UFormField>
            <UFormField v-if="plan.payment === 'transfer'" label="Bank reference" :help="`Check that ${price} has arrived first. It is added to your income and to their billing history.`" required>
              <UInput v-model="plan.reference" maxlength="100" class="w-full" />
            </UFormField>
          </template>
        </template>
      </div>
    </AppConfirmModal>
  </div>
</template>
