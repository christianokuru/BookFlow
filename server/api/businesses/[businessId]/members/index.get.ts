import { defineBusinessHandler } from '../../../../lib/http'
import { listMembers } from '../../../../modules/members/service'

export default defineBusinessHandler('members:read', ({ ctx, businessId }) => listMembers(ctx, businessId))
