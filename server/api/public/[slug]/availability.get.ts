import { getRouterParam } from 'h3'
import { availabilityQuery } from '../../../../shared/schemas/booking'
import { defineApiHandler, readQuery } from '../../../lib/http'
import { enforceEdgeLimit } from '../../../lib/rate-limit'
import { getPublicAvailability } from '../../../modules/availability/service'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'availability')
  return getPublicAvailability(ctx, getRouterParam(event, 'slug') ?? '', readQuery(event, availabilityQuery))
})
