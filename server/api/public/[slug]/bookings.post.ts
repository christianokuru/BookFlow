import { getRouterParam, setResponseStatus } from 'h3'
import { publicBookingInput } from '../../../../shared/schemas/booking'
import { defineApiHandler, readBody } from '../../../lib/http'
import { clientIp, enforceLimit } from '../../../lib/rate-limit'
import { createPublicBooking } from '../../../modules/bookings/create'

const HOUR = 3600

export default defineApiHandler(async ({ event, ctx }) => {
  const slug = (getRouterParam(event, 'slug') ?? '').toLowerCase()
  const input = await readBody(event, publicBookingInput)
  await enforceLimit(ctx.db, 'booking-ip', clientIp(event), 10, HOUR)
  await enforceLimit(ctx.db, 'booking-email', `${slug}:${input.customer.email}`, 5, HOUR)
  const created = await createPublicBooking(ctx, slug, input)
  setResponseStatus(event, 201)
  return created
})
