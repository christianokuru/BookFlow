import { setResponseStatus } from 'h3'
import { inviteInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { inviteMember } from '../../../../modules/members/service'

export default defineBusinessHandler('members:write', async ({ event, ctx, businessId, user, role }) => {
  const input = await readBody(event, inviteInput)
  const invitation = await inviteMember(ctx, businessId, { userId: user.id, role, name: user.name }, input)
  setResponseStatus(event, 201)
  return invitation
})
