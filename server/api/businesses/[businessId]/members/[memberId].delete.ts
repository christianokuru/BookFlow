import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { removeMember } from '../../../../modules/members/service'

export default defineBusinessHandler('members:write', async ({ event, ctx, businessId, user, role }) => {
  await removeMember(ctx, businessId, { userId: user.id, role }, uuidParam(event, 'memberId', 'Member'))
  return null
})
