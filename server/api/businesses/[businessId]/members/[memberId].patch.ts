import { updateMemberInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../lib/http'
import { updateMemberRole } from '../../../../modules/members/service'

export default defineBusinessHandler('members:write', async ({ event, ctx, businessId, user, role }) => {
  const memberId = uuidParam(event, 'memberId', 'Member')
  const input = await readBody(event, updateMemberInput)
  return updateMemberRole(ctx, businessId, { userId: user.id, role }, memberId, input.role)
})
