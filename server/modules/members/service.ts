import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm'
import type { z } from 'zod'
import type { inviteInput } from '../../../shared/schemas/business'
import type { InvitationDto, MemberDto } from '../../../shared/types/api'
import type { Role } from '../../../shared/utils/constants'
import { canManageRole } from '../../../shared/utils/permissions'
import type { Executor } from '../../db/client'
import { businesses, invitations, memberships, staffMembers, user } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { randomToken, sha256 } from '../../lib/crypto'
import { AppError, notFound } from '../../lib/errors'
import { enforceLimit } from '../../lib/rate-limit'
import { getEffectivePlan } from '../billing/limits'
import { lockBusiness } from '../business/lock'
import { sendInvitationEmail } from '../notifications/auth-email'

export interface MemberActor { userId: string, role: Role }

const INVITATION_DAYS = 7
const INVITATIONS_PER_HOUR = 20

const isOpen = and(isNull(invitations.acceptedAt), isNull(invitations.revokedAt))
const forbidden = (message: string) => new AppError('FORBIDDEN', message)

function toInvitationDto(row: typeof invitations.$inferSelect): InvitationDto {
  return { id: row.id, email: row.email, role: row.role, expiresAt: row.expiresAt.toISOString(), createdAt: row.createdAt.toISOString() }
}

function toMemberDto(member: typeof memberships.$inferSelect, account: { name: string, email: string }): MemberDto {
  return {
    id: member.id, userId: member.userId, name: account.name, email: account.email,
    role: member.role, joinedAt: member.createdAt.toISOString()
  }
}

export async function listMembers(ctx: AppContext, businessId: string): Promise<{ members: MemberDto[], invitations: InvitationDto[] }> {
  const [members, open] = await Promise.all([
    ctx.db.select({ member: memberships, name: user.name, email: user.email }).from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(memberships.businessId, businessId))
      .orderBy(asc(memberships.createdAt)),
    ctx.db.select().from(invitations).where(and(eq(invitations.businessId, businessId), isOpen)).orderBy(desc(invitations.createdAt))
  ])
  return { members: members.map(row => toMemberDto(row.member, row)), invitations: open.map(toInvitationDto) }
}

/** Locks a member the actor is allowed to act on. The one place that decides who may touch whom. */
async function lockManageableMember(tx: Executor, businessId: string, actor: MemberActor, memberId: string) {
  const [target] = await tx.select({ member: memberships, name: user.name, email: user.email }).from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.businessId, businessId), eq(memberships.id, memberId)))
    .for('update', { of: memberships })
  if (!target) throw notFound('Member')
  if (target.member.userId === actor.userId) throw forbidden('You cannot change your own membership.')
  if (target.member.role === 'owner') throw forbidden('The owner cannot be changed or removed.')
  if (!canManageRole(actor.role, target.member.role)) throw forbidden('Only the owner can manage admins.')
  return target
}

/** People who lose their admin role must not keep a way back in through invitations they sent. */
const revokeInvitationsFrom = (tx: Executor, businessId: string, userId: string) => tx.update(invitations)
  .set({ revokedAt: new Date() })
  .where(and(eq(invitations.businessId, businessId), eq(invitations.invitedBy, userId), isOpen))

export async function updateMemberRole(
  ctx: AppContext, businessId: string, actor: MemberActor, memberId: string, role: 'admin' | 'staff'
): Promise<MemberDto> {
  return ctx.db.transaction(async (tx) => {
    const target = await lockManageableMember(tx, businessId, actor, memberId)
    if (!canManageRole(actor.role, role)) throw forbidden('Only the owner can appoint admins.')
    const [updated] = await tx.update(memberships).set({ role })
      .where(and(eq(memberships.businessId, businessId), eq(memberships.id, memberId))).returning()
    if (role === 'staff') await revokeInvitationsFrom(tx, businessId, target.member.userId)
    return toMemberDto(updated!, target)
  })
}

export async function removeMember(ctx: AppContext, businessId: string, actor: MemberActor, memberId: string) {
  await ctx.db.transaction(async (tx) => {
    const { member } = await lockManageableMember(tx, businessId, actor, memberId)
    await tx.delete(memberships).where(and(eq(memberships.businessId, businessId), eq(memberships.id, memberId)))
    // Their calendar and its bookings stay; only the link to the login goes.
    await tx.update(staffMembers).set({ userId: null })
      .where(and(eq(staffMembers.businessId, businessId), eq(staffMembers.userId, member.userId)))
    await revokeInvitationsFrom(tx, businessId, member.userId)
  })
}

export async function inviteMember(
  ctx: AppContext, businessId: string, actor: MemberActor & { name: string }, { email, role }: z.output<typeof inviteInput>
): Promise<InvitationDto> {
  if (!canManageRole(actor.role, role)) throw forbidden('Only the owner can invite admins.')
  const plan = await getEffectivePlan(ctx.db, businessId)
  if (!plan.features.teamMembers) throw new AppError('PLAN_LIMIT_REACHED', 'Team members are not included in your plan.')
  // Outside the transaction, so rejected attempts count too.
  await enforceLimit(ctx.db, 'invitation', businessId, INVITATIONS_PER_HOUR, 60 * 60)

  const token = randomToken()
  const { business, invitation } = await ctx.db.transaction(async (tx) => {
    const business = await lockBusiness(tx, businessId)
    const [member] = await tx.select({ id: memberships.id }).from(memberships)
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(and(eq(memberships.businessId, businessId), eq(sql`lower(${user.email})`, email)))
    if (member) throw new AppError('CONFLICT', 'This person is already on your team.', { email: 'Already a member' })

    const previous = and(eq(invitations.businessId, businessId), eq(sql`lower(${invitations.email})`, email), isOpen)
    const [open] = await tx.select({ role: invitations.role }).from(invitations).where(previous).for('update')
    if (open && !canManageRole(actor.role, open.role)) throw forbidden('Only the owner can replace this invitation.')
    if (open) await tx.update(invitations).set({ revokedAt: new Date() }).where(previous)

    const [invitation] = await tx.insert(invitations).values({
      businessId,
      email,
      role,
      tokenHash: sha256(token),
      invitedBy: actor.userId,
      expiresAt: new Date(Date.now() + INVITATION_DAYS * 86_400_000)
    }).returning()
    return { business, invitation: invitation! }
  })

  ctx.defer(() => sendInvitationEmail(ctx, {
    businessId, to: email, businessName: business.name, inviterName: actor.name, role, url: `${ctx.env.appUrl}/invite/${token}`
  }))
  return toInvitationDto(invitation)
}

export async function revokeInvitation(ctx: AppContext, businessId: string, actor: MemberActor, invitationId: string) {
  await ctx.db.transaction(async (tx) => {
    const own = and(eq(invitations.businessId, businessId), eq(invitations.id, invitationId), isOpen)
    const [invitation] = await tx.select({ role: invitations.role }).from(invitations).where(own).for('update')
    if (!invitation) throw notFound('Invitation')
    if (!canManageRole(actor.role, invitation.role)) throw forbidden('Only the owner can withdraw this invitation.')
    await tx.update(invitations).set({ revokedAt: new Date() }).where(own)
  })
}

/** Used, withdrawn, expired and unknown links all look the same to the visitor. */
const usableInvitation = (token: string) => and(
  eq(invitations.tokenHash, sha256(token)), isOpen, sql`${invitations.expiresAt} > now()`
)
const invitationGone = () => new AppError('NOT_FOUND', 'This invitation is no longer valid. Ask for a new one.')

export async function getInvitationPreview(ctx: AppContext, token: string) {
  const [row] = await ctx.db.select({ invitation: invitations, businessName: businesses.name }).from(invitations)
    .innerJoin(businesses, eq(businesses.id, invitations.businessId))
    .where(usableInvitation(token))
  if (!row) throw invitationGone()
  const { role, email, expiresAt } = row.invitation
  return { businessName: row.businessName, role, email, expiresAt: expiresAt.toISOString() }
}

export async function acceptInvitation(
  ctx: AppContext, account: { id: string, email: string, emailVerified: boolean }, token: string
): Promise<{ businessId: string }> {
  return ctx.db.transaction(async (tx) => {
    // The row lock makes the link single use: a parallel request waits, then no longer finds it open.
    const [invitation] = await tx.select().from(invitations).where(usableInvitation(token)).for('update')
    if (!invitation) throw invitationGone()
    // Holding the link is not enough: it may have been forwarded.
    if (!account.emailVerified || account.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw forbidden('This invitation was sent to a different email address. Sign in with that address to accept it.')
    }
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, invitation.id))
    // An existing membership keeps its role.
    await tx.insert(memberships).values({ businessId: invitation.businessId, userId: account.id, role: invitation.role })
      .onConflictDoNothing({ target: [memberships.businessId, memberships.userId] })
    return { businessId: invitation.businessId }
  })
}
