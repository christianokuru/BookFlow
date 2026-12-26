import { getRouterParam } from 'h3'
import { defineApiHandler } from '../../../lib/http'
import { enforceEdgeLimit } from '../../../lib/rate-limit'
import { getPublicBusiness } from '../../../modules/business/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'public-business')
  return getPublicBusiness(ctx, getRouterParam(event, 'slug') ?? '')
})
