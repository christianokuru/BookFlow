import { getRouterParam } from 'h3'
import { defineApiHandler } from '../../../../lib/http'
import { enforceEdgeLimit } from '../../../../lib/rate-limit'
import { getPublicBooking } from '../../../../modules/bookings/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'booking-link')
  return getPublicBooking(ctx, getRouterParam(event, 'token') ?? '')
})
