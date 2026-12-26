import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { revokeInvitation } from '../../../../modules/members/service'

export default defineBusinessHandler('members:write', async ({ event, ctx, businessId, user, role }) => {
  await revokeInvitation(ctx, businessId, { userId: user.id, role }, uuidParam(event, 'invitationId', 'Invitation'))
  return null
})
