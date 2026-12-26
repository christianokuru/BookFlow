import { getRouterParam } from 'h3'
import { cancelInput } from '../../../../../shared/schemas/booking'
import { defineApiHandler, readBody } from '../../../../lib/http'
import { clientIp, enforceLimit } from '../../../../lib/rate-limit'
import { cancelPublicBooking } from '../../../../modules/bookings/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceLimit(ctx.db, 'booking-change-ip', clientIp(event), 20, 3600)
  const { reason } = await readBody(event, cancelInput)
  return cancelPublicBooking(ctx, getRouterParam(event, 'token') ?? '', reason)
})
