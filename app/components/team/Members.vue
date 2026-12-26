<script setup lang="ts">
import type { InvitationDto, MemberDto } from '#shared/types/api'
import type { Role } from '#shared/utils/constants'
import { canManageRole } from '#shared/utils/permissions'
import { useAction } from '~/composables/useAction'

const ROLE_LABELS: Record<Role, string> = { owner: 'Owner', admin: 'Admin', staff: 'Staff' }

const { me } = useMe()
const { api, business, can } = useBusiness()
const editable = can('members:write')
const { data, error, refresh } = useFetch<{ members: MemberDto[], invitations: InvitationDto[] }>(() => `${api.value}/members`)

const canManage = (role: Role) => editable && role !== 'owner' && canManageRole(business.value!.role, role)
const canManageMember = (member: MemberDto) => member.userId !== me.value?.user.id && canManage(member.role)
const roleItems = (['staff', 'admin'] satisfies Role[]).filter(canManage).map((value): { value: Role, label: string } => ({ value, label: ROLE_LABELS[value] }))
const day = (iso: string) => formatInZone(iso, business.value!.timezone, { day: 'numeric', month: 'short', year: 'numeric' })
const isExpired = (invitation: InvitationDto) => Date.parse(invitation.expiresAt) < Date.now()

const inviteOpen = ref(false)
function onInvited(invitation: InvitationDto) {
  if (!data.value) return
  // Inviting the same address again replaces the earlier invitation.
  const others = data.value.invitations.filter(i => i.email !== invitation.email)
  data.value = { ...data.value, invitations: [invitation, ...others] }
}

const { pending: rolePending, run: runRole } = useAction({ toast: true })
const changeRole = (member: MemberDto, role: Role) => runRole(async () => {
  const updated = await $fetch<MemberDto>(`${api.value}/members/${member.id}`, { method: 'PATCH', body: { role } })
  if (data.value) data.value = { ...data.value, members: data.value.members.map(m => m.id === updated.id ? updated : m) }
}, { success: `${member.name} is now ${role === 'admin' ? 'an admin' : 'staff'}` })

/** Both actions end someone's access, so they share one confirmation. */
type Removal = { kind: 'member', member: MemberDto } | { kind: 'invitation', invitation: InvitationDto }
const removal = ref<Removal | null>(null)
const removalOpen = computed({ get: () => !!removal.value, set: (isOpen) => { if (!isOpen) removal.value = null } })
const removalCopy = computed(() => removal.value?.kind === 'member'
  ? { title: `Remove ${removal.value.member.name}?`, description: 'They lose access to this dashboard immediately. Their staff calendar and bookings stay.', confirm: 'Remove member', success: 'Member removed' }
  : { title: `Revoke the invitation to ${removal.value?.invitation.email}?`, description: 'The link in their email stops working.', confirm: 'Revoke invitation', success: 'Invitation revoked' })
const { pending: removalPending, run: runRemoval } = useAction({ toast: true })
async function confirmRemoval() {
  const target = removal.value
  if (!target) return
  const path = target.kind === 'member' ? `members/${target.member.id}` : `invitations/${target.invitation.id}`
  if (!await runRemoval(() => $fetch<unknown>(`${api.value}/${path}`, { method: 'DELETE' }), { success: removalCopy.value.success })) return
  removal.value = null
  await refresh()
}
</script>

<template>
  <AppPanel title="Logins" description="The people who can sign in to this dashboard. A login does not add a calendar customers can book.">
    <template v-if="editable" #actions>
      <UButton icon="i-lucide-user-plus" color="neutral" variant="subtle" label="Invite" @click="() => { inviteOpen = true }" />
    </template>

    <AppErrorState v-if="error" :message="toApiError(error).message" @retry="refresh()" />
    <SettingsListSkeleton v-else-if="!data" :rows="2" class="-mx-5" />
    <ul v-else class="-mx-5 -mb-5 divide-y divide-default border-t border-default">
      <li v-for="member in data.members" :key="member.id" class="flex items-center gap-3 px-5 py-3.5">
        <UAvatar :alt="member.name" size="lg" />
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium text-highlighted">{{ member.name }}<span v-if="member.userId === me?.user.id" class="font-normal text-muted"> (you)</span></p>
          <p class="truncate text-sm text-muted">{{ member.email }}</p>
        </div>
        <template v-if="canManageMember(member)">
          <USelect v-if="roleItems.length > 1" :model-value="member.role" :items="roleItems" :disabled="rolePending" class="w-24 sm:w-28" :aria-label="`Role of ${member.name}`" @update:model-value="changeRole(member, $event)" />
          <span v-else class="text-sm text-toned">{{ ROLE_LABELS[member.role] }}</span>
          <UButton icon="i-lucide-user-minus" color="neutral" variant="ghost" square class="max-sm:size-11 max-sm:justify-center" :aria-label="`Remove ${member.name}`" @click="() => { removal = { kind: 'member', member } }" />
        </template>
        <UBadge v-else :label="ROLE_LABELS[member.role]" color="neutral" variant="subtle" class="rounded-full" />
      </li>
      <li v-for="invitation in data.invitations" :key="invitation.id" class="flex items-center gap-3 px-5 py-3.5">
        <span class="grid size-9 shrink-0 place-items-center rounded-full border border-dashed border-accented"><UIcon name="i-lucide-mail" class="size-4 text-muted" /></span>
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium text-toned">{{ invitation.email }}</p>
          <p class="text-sm" :class="isExpired(invitation) ? 'text-warning' : 'text-muted'">
            {{ ROLE_LABELS[invitation.role] }} · {{ isExpired(invitation) ? 'Expired' : 'Invited, expires' }} {{ day(invitation.expiresAt) }}
          </p>
        </div>
        <UButton v-if="canManage(invitation.role)" color="neutral" variant="ghost" label="Revoke" :aria-label="`Revoke invitation to ${invitation.email}`" @click="() => { removal = { kind: 'invitation', invitation } }" />
      </li>
    </ul>

    <template v-if="editable">
      <TeamInviteModal v-model:open="inviteOpen" @invited="onInvited" />
      <AppConfirmModal
        v-model:open="removalOpen"
        :title="removalCopy.title"
        :description="removalCopy.description"
        :confirm-label="removalCopy.confirm"
        color="error"
        :loading="removalPending"
        @confirm="confirmRemoval"
      />
    </template>
  </AppPanel>
</template>
