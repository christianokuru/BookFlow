import { getRouterParam, setResponseStatus } from 'h3'
import { publicBookingInput } from '../../../../shared/schemas/booking'
import { defineApiHandler, readBody } from '../../../lib/http'
import { clientIp, enforceLimit } from '../../../lib/rate-limit'
import { createPublicBooking } from '../../../modules/bookings/create'

const HOUR = 3600

export default defineApiHandler(async ({ event, ctx }) => {
  const slug = (getRouterParam(event, 'slug') ?? '').toLowerCase()
  const input = await readBody(event, publicBookingInput)
  // Nigerian mobile networks put many customers behind one address, so the strict limit is per
  // business and the overall one only stops floods.
  await enforceLimit(ctx.db, 'booking-ip', `${slug}:${clientIp(event)}`, 10, HOUR)
  await enforceLimit(ctx.db, 'booking-ip-all', clientIp(event), 60, HOUR)
  await enforceLimit(ctx.db, 'booking-email', `${slug}:${input.customer.email}`, 5, HOUR)
  const created = await createPublicBooking(ctx, slug, input)
  setResponseStatus(event, 201)
  return created
})
