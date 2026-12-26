import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as s from '../../server/db/schema'
import { sha256 } from '../../server/lib/crypto'
import {
  acceptInvitation, getInvitationPreview, inviteMember, listMembers, removeMember, revokeInvitation, updateMemberRole
} from '../../server/modules/members/service'
import { sendInvitationEmail } from '../../server/modules/notifications/auth-email'
import { createTestContext, seedBusiness } from '../helpers/context'

vi.mock('../../server/modules/notifications/auth-email', () => ({ sendInvitationEmail: vi.fn(async () => {}) }))
const sentEmail = vi.mocked(sendInvitationEmail)
beforeEach(() => sentEmail.mockClear())

const { ctx, db, close, flush } = createTestContext()
afterAll(close)

const newUser = async (email = `${randomUUID()}@test.local`, emailVerified = true) =>
  (await db.insert(s.user).values({ name: 'Team Mate', email, emailVerified }).returning())[0]!

/** A tenant with an owner, two admins and two staff logins. */
async function seedTeam(planId = 'business') {
  const seed = await seedBusiness(db, { planId })
  const add = async (role: 'admin' | 'staff') => {
    const account = await newUser()
    const [member] = await db.insert(s.memberships).values({ businessId: seed.businessId, userId: account.id, role }).returning()
    return { memberId: member!.id, account, actor: { userId: account.id, role, name: 'Team Mate' } }
  }
  const [ownerMember] = await db.select().from(s.memberships).where(eq(s.memberships.businessId, seed.businessId))
  return {
    ...seed,
    ownerActor: { memberId: ownerMember!.id, actor: { userId: seed.owner.id, role: 'owner' as const, name: 'Ada Owner' } },
    admin: await add('admin'), otherAdmin: await add('admin'), staffer: await add('staff'), otherStaffer: await add('staff')
  }
}
const roleOf = async (memberId: string) => (await db.select().from(s.memberships).where(eq(s.memberships.id, memberId)))[0]?.role

async function invite(team: Awaited<ReturnType<typeof seedTeam>>, email: string, role: 'admin' | 'staff' = 'staff') {
  sentEmail.mockClear()
  const invitation = await inviteMember(ctx, team.businessId, team.ownerActor.actor, { email, role })
  await flush()
  return { invitation, token: sentEmail.mock.calls[0]![1].url.split('/invite/')[1]! }
}

describe('privilege escalation', () => {
  it('nobody changes or removes their own membership', async () => {
    const t = await seedTeam()
    for (const { actor, memberId } of [t.ownerActor, t.admin, t.staffer]) {
      await expect(updateMemberRole(ctx, t.businessId, actor, memberId, 'admin')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(removeMember(ctx, t.businessId, actor, memberId)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
    expect(await roleOf(t.ownerActor.memberId)).toBe('owner')
    expect(await roleOf(t.staffer.memberId)).toBe('staff')
  })

  it('nobody touches the owner', async () => {
    const t = await seedTeam()
    for (const { actor } of [t.admin, t.staffer, { actor: { userId: randomUUID(), role: 'owner' as const } }]) {
      await expect(updateMemberRole(ctx, t.businessId, actor, t.ownerActor.memberId, 'staff')).rejects.toMatchObject({ code: 'FORBIDDEN' })
      await expect(removeMember(ctx, t.businessId, actor, t.ownerActor.memberId)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    }
    expect(await roleOf(t.ownerActor.memberId)).toBe('owner')
  })

  it('admins manage staff only and cannot appoint or invite admins', async () => {
    const t = await seedTeam()
    const { actor } = t.admin
    const forbidden = { code: 'FORBIDDEN' }
    await expect(updateMemberRole(ctx, t.businessId, actor, t.staffer.memberId, 'admin')).rejects.toMatchObject(forbidden)
    await expect(updateMemberRole(ctx, t.businessId, actor, t.otherAdmin.memberId, 'staff')).rejects.toMatchObject(forbidden)
    await expect(removeMember(ctx, t.businessId, actor, t.otherAdmin.memberId)).rejects.toMatchObject(forbidden)
    await expect(inviteMember(ctx, t.businessId, actor, { email: 'x@test.local', role: 'admin' })).rejects.toMatchObject(forbidden)
    await removeMember(ctx, t.businessId, actor, t.staffer.memberId)
    expect(await roleOf(t.staffer.memberId)).toBeUndefined()
  })

  it('staff cannot manage anyone, even other staff', async () => {
    const t = await seedTeam()
    await expect(updateMemberRole(ctx, t.businessId, t.staffer.actor, t.otherStaffer.memberId, 'staff')).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(removeMember(ctx, t.businessId, t.staffer.actor, t.otherStaffer.memberId)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(inviteMember(ctx, t.businessId, t.staffer.actor, { email: 'x@test.local', role: 'staff' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('admins cannot replace or withdraw an invitation for an admin', async () => {
    const t = await seedTeam()
    const { invitation, token } = await invite(t, 'boss@test.local', 'admin')
    await expect(inviteMember(ctx, t.businessId, t.admin.actor, { email: 'boss@test.local', role: 'staff' })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(revokeInvitation(ctx, t.businessId, t.admin.actor, invitation.id)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect((await getInvitationPreview(ctx, token)).role).toBe('admin')
  })

  it('withdraws open invitations sent by an admin who is demoted or removed', async () => {
    const t = await seedTeam()
    await inviteMember(ctx, t.businessId, t.admin.actor, { email: 'one@test.local', role: 'staff' })
    await inviteMember(ctx, t.businessId, t.otherAdmin.actor, { email: 'two@test.local', role: 'staff' })
    expect((await updateMemberRole(ctx, t.businessId, t.ownerActor.actor, t.admin.memberId, 'staff')).role).toBe('staff')
    expect((await listMembers(ctx, t.businessId)).invitations.map(i => i.email)).toEqual(['two@test.local'])
    await removeMember(ctx, t.businessId, t.ownerActor.actor, t.otherAdmin.memberId)
    expect((await listMembers(ctx, t.businessId)).invitations).toEqual([])
  })
})

describe('tenant isolation', () => {
  it('hides members and invitations of another business, even from its owner', async () => {
    const [a, b] = [await seedTeam(), await seedTeam()]
    const { invitation, token } = await invite(b, 'theirs@test.local')
    const { actor } = a.ownerActor
    await expect(updateMemberRole(ctx, a.businessId, actor, b.staffer.memberId, 'admin')).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(removeMember(ctx, a.businessId, actor, b.staffer.memberId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(revokeInvitation(ctx, a.businessId, actor, invitation.id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const list = await listMembers(ctx, a.businessId)
    expect(list.members).toHaveLength(5)
    expect(list.invitations).toEqual([])
    expect((await getInvitationPreview(ctx, token)).email).toBe('theirs@test.local')
  })
})

describe('inviteMember', () => {
  it('needs a plan with team members', async () => {
    const t = await seedTeam('free')
    await expect(inviteMember(ctx, t.businessId, t.ownerActor.actor, { email: 'x@test.local', role: 'staff' })).rejects.toMatchObject({ code: 'PLAN_LIMIT_REACHED' })
  })

  it('emails a link and stores only its hash', async () => {
    const t = await seedTeam()
    const { invitation, token } = await invite(t, 'new@test.local')
    expect(sentEmail.mock.calls[0]![1]).toMatchObject({
      to: 'new@test.local', businessName: 'Ada Beauty', inviterName: 'Ada Owner', role: 'staff', url: `http://localhost:3000/invite/${token}`
    })
    const [row] = await db.select().from(s.invitations).where(eq(s.invitations.id, invitation.id))
    expect(row!.tokenHash).toBe(sha256(token))
    expect(JSON.stringify([row, invitation])).not.toContain(token)
    expect(Math.round((row!.expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(7)
  })

  it('rejects people already on the team', async () => {
    const t = await seedTeam()
    await expect(inviteMember(ctx, t.businessId, t.ownerActor.actor, { email: t.staffer.account.email, role: 'staff' }))
      .rejects.toMatchObject({ code: 'CONFLICT', fields: { email: expect.any(String) } })
  })

  it('keeps one open invitation per email and disables the older link', async () => {
    const t = await seedTeam()
    const older = await invite(t, 'again@test.local')
    const newer = await invite(t, 'again@test.local', 'admin')
    await expect(getInvitationPreview(ctx, older.token)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await getInvitationPreview(ctx, newer.token)).toMatchObject({ businessName: 'Ada Beauty', role: 'admin', email: 'again@test.local' })
    await Promise.all([1, 2, 3].map(() => inviteMember(ctx, t.businessId, t.ownerActor.actor, { email: 'again@test.local', role: 'staff' })))
    expect((await listMembers(ctx, t.businessId)).invitations).toHaveLength(1)
  })

  it('is rate limited per business', async () => {
    const [a, b] = [await seedTeam(), await seedTeam()]
    for (let i = 0; i < 20; i++) await inviteMember(ctx, a.businessId, a.ownerActor.actor, { email: `p${i}@test.local`, role: 'staff' })
    await expect(inviteMember(ctx, a.businessId, a.ownerActor.actor, { email: 'more@test.local', role: 'staff' })).rejects.toMatchObject({ code: 'RATE_LIMITED' })
    await inviteMember(ctx, b.businessId, b.ownerActor.actor, { email: 'fine@test.local', role: 'staff' })
  })
})

describe('acceptInvitation', () => {
  it('adds the invited person once, whatever the case of their email', async () => {
    const t = await seedTeam()
    const email = `mixed-${randomUUID()}@test.local`
    const { token } = await invite(t, email)
    const account = await newUser(email.toUpperCase())
    const results = await Promise.allSettled([1, 2, 3].map(() => acceptInvitation(ctx, account, token)))
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
    const mine = (await listMembers(ctx, t.businessId)).members.filter(m => m.userId === account.id)
    expect(mine).toMatchObject([{ role: 'staff' }])
    await expect(getInvitationPreview(ctx, token)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('refuses other accounts and unverified emails without using up the link', async () => {
    const t = await seedTeam()
    const email = `${randomUUID()}@test.local`
    const { token } = await invite(t, email)
    await expect(acceptInvitation(ctx, await newUser(), token)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    const account = await newUser(email, false)
    await expect(acceptInvitation(ctx, account, token)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    expect(await acceptInvitation(ctx, { ...account, emailVerified: true }, token)).toEqual({ businessId: t.businessId })
  })

  it('refuses withdrawn, expired and made-up links', async () => {
    const t = await seedTeam()
    const account = await newUser()
    const withdrawn = await invite(t, account.email)
    await revokeInvitation(ctx, t.businessId, t.ownerActor.actor, withdrawn.invitation.id)
    const expired = await invite(t, account.email)
    await db.update(s.invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.invitations.id, expired.invitation.id))
    for (const token of [withdrawn.token, expired.token, 'x'.repeat(43)]) {
      await expect(acceptInvitation(ctx, account, token)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    }
  })

  it('does not change the role of an existing member', async () => {
    const t = await seedTeam()
    const email = `${randomUUID()}@test.local`
    const { token } = await invite(t, email)
    const account = await newUser(email)
    const [member] = await db.insert(s.memberships).values({ businessId: t.businessId, userId: account.id, role: 'admin' }).returning()
    await acceptInvitation(ctx, account, token)
    expect(await roleOf(member!.id)).toBe('admin')
  })
})

it('unlinks the calendar of a removed member', async () => {
  const t = await seedTeam()
  const [calendar] = await db.insert(s.staffMembers).values({ businessId: t.businessId, userId: t.staffer.account.id, name: 'Mate' }).returning()
  await removeMember(ctx, t.businessId, t.ownerActor.actor, t.staffer.memberId)
  expect(await db.select().from(s.staffMembers).where(eq(s.staffMembers.id, calendar!.id))).toMatchObject([{ userId: null, name: 'Mate' }])
})
