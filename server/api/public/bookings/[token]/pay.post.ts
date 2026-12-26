import { getRouterParam } from 'h3'
import { payBookingInput } from '../../../../../shared/schemas/payment'
import { defineApiHandler, readBody } from '../../../../lib/http'
import { clientIp, enforceLimit } from '../../../../lib/rate-limit'
import { payPublicBooking } from '../../../../modules/bookings/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceLimit(ctx.db, 'booking-pay-ip', clientIp(event), 30, 3600)
  const { pay } = await readBody(event, payBookingInput)
  return payPublicBooking(ctx, getRouterParam(event, 'token') ?? '', pay)
})
