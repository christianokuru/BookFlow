<script setup lang="ts">
interface InvitationPreview { businessName: string, role: 'admin' | 'staff', email: string, expiresAt: string }

definePageMeta({ layout: 'auth' })

const route = useRoute()
const token = String(route.params.token)
const returnTo = { redirect: route.path }

useHead({ title: 'Join a team' })
usePrivatePage()
const event = useRequestEvent()

const { me, refreshMe } = useMe()
const { selectBusiness } = useBusiness()
const [{ data: invitation, error, refresh }] = await Promise.all([
  useFetch<InvitationPreview>(`/api/invitations/${encodeURIComponent(token)}`, { key: 'invitation' }),
  // Knowing who is signed in only improves the wording; the invitation still shows without it.
  refreshMe().catch(() => null)
])
/** Used, revoked, expired and mistyped links are all "not valid" to the API. */
const isInvalid = computed(() => !!error.value?.statusCode && error.value.statusCode < 500)
if (event && error.value) setResponseStatus(event, isInvalid.value ? 404 : 503)

const isRightAccount = computed(() => me.value?.user.email.toLowerCase() === invitation.value?.email.toLowerCase())
const roleSummary = computed(() => invitation.value?.role === 'admin'
  ? 'As an admin you can manage bookings, customers, services, payments and the team.'
  : 'As staff you can manage bookings and customers.')

const accepting = ref(false)
const failure = ref<string | null>(null)

async function accept() {
  accepting.value = true
  failure.value = null
  try {
    const { businessId } = await $fetch<{ businessId: string }>('/api/invitations/accept', { method: 'POST', body: { token } })
    await refreshMe()
    selectBusiness(businessId)
    await navigateTo('/dashboard', { replace: true })
  } catch (cause) {
    failure.value = toApiError(cause).message
    accepting.value = false
  }
}

const switching = ref(false)
async function switchAccount() {
  switching.value = true
  failure.value = null
  const { error: signOutError } = await authClient.signOut()
  if (signOutError) {
    failure.value = 'We could not sign you out. Check your connection and try again.'
    switching.value = false
    return
  }
  // A full load drops everything the previous account had in memory.
  await navigateTo({ path: '/login', query: returnTo }, { external: true })
}
</script>

<template>
  <div class="text-center">
    <template v-if="invitation">
      <span class="mx-auto mb-5 grid size-14 place-items-center rounded-2xl border border-primary/30 bg-primary/10">
        <UIcon name="i-lucide-users" class="size-7 text-primary" />
      </span>
      <h1 class="text-xl font-semibold tracking-tight text-highlighted">Join {{ invitation.businessName }} on BookFlow</h1>
      <p class="mt-2 text-muted">{{ roleSummary }}</p>
      <p class="mt-5 rounded-lg border border-default bg-elevated/50 px-3 py-2.5 text-sm break-words text-toned">
        Invitation for <strong class="font-medium text-highlighted">{{ invitation.email }}</strong>
      </p>

      <PublicAlert v-if="failure" class="mt-5 text-start" :title="failure" role="alert" />

      <div class="mt-6 space-y-3">
        <template v-if="!me">
          <UButton :to="{ path: '/register', query: returnTo }" label="Create an account" block size="xl" />
          <UButton :to="{ path: '/login', query: returnTo }" label="I already have an account" block size="xl" color="neutral" variant="subtle" />
          <p class="text-sm text-muted">Use the email address above. You will come back here to accept.</p>
        </template>
        <template v-else-if="isRightAccount">
          <UButton label="Accept invitation" block size="xl" :loading="accepting" @click="accept" />
        </template>
        <template v-else>
          <p class="text-sm text-toned">
            You are signed in as <strong class="font-medium break-all text-highlighted">{{ me.user.email }}</strong>. This invitation belongs to a different address.
          </p>
          <UButton label="Switch account" block size="xl" :loading="switching" @click="switchAccount" />
          <UButton to="/dashboard" label="Stay signed in" block size="xl" color="neutral" variant="ghost" />
        </template>
      </div>
    </template>

    <template v-else>
      <span class="mx-auto mb-5 grid size-14 place-items-center rounded-2xl border border-default bg-elevated">
        <UIcon :name="isInvalid ? 'i-lucide-link-2-off' : 'i-lucide-cloud-off'" class="size-7 text-muted" />
      </span>
      <h1 class="text-xl font-semibold tracking-tight text-highlighted">{{ isInvalid ? 'This invitation is no longer valid' : 'We could not load this invitation' }}</h1>
      <p class="mt-2 text-muted">
        {{ isInvalid ? 'It has expired, been withdrawn or already been used. Ask the person who invited you to send a new one.' : 'Check your connection and try again.' }}
      </p>
      <UButton v-if="isInvalid" class="mt-6" :to="me ? '/dashboard' : '/login'" :label="me ? 'Go to dashboard' : 'Sign in'" color="neutral" variant="subtle" />
      <UButton v-else class="mt-6" label="Try again" icon="i-lucide-refresh-cw" @click="refresh()" />
    </template>
  </div>
</template>
