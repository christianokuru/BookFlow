import { acceptInvitationInput } from '../../../shared/schemas/business'
import { defineUserHandler, readBody } from '../../lib/http'
import { acceptInvitation } from '../../modules/members/service'

export default defineUserHandler(async ({ event, ctx, user }) => {
  const { token } = await readBody(event, acceptInvitationInput)
  return acceptInvitation(ctx, user, token)
})
