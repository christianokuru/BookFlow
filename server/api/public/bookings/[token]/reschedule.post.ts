import { getRouterParam } from 'h3'
import { customerRescheduleInput } from '../../../../../shared/schemas/booking'
import { defineApiHandler, readBody } from '../../../../lib/http'
import { clientIp, enforceLimit } from '../../../../lib/rate-limit'
import { reschedulePublicBooking } from '../../../../modules/bookings/public'

export default defineApiHandler(async ({ event, ctx }) => {
  await enforceLimit(ctx.db, 'booking-change-ip', clientIp(event), 20, 3600)
  const { startsAt } = await readBody(event, customerRescheduleInput)
  return reschedulePublicBooking(ctx, getRouterParam(event, 'token') ?? '', new Date(startsAt))
})
