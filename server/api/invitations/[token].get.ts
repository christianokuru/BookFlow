import { getRouterParam } from 'h3'
import { defineApiHandler } from '../../lib/http'
import { enforceEdgeLimit } from '../../lib/rate-limit'
import { getInvitationPreview } from '../../modules/members/service'

/** Public: the invited person may not have an account yet. The token is the credential. */
export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'invitation')
  return getInvitationPreview(ctx, getRouterParam(event, 'token') ?? '')
})
