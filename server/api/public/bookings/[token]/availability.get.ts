import { getRouterParam } from 'h3'
import { dateRangeQuery } from '../../../../../shared/schemas/booking'
import { defineApiHandler, readQuery } from '../../../../lib/http'
import { enforceEdgeLimit } from '../../../../lib/rate-limit'
import { getRescheduleAvailability } from '../../../../modules/bookings/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'availability')
  return getRescheduleAvailability(ctx, getRouterParam(event, 'token') ?? '', readQuery(event, dateRangeQuery))
})
