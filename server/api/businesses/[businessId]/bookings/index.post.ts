import { setResponseStatus } from 'h3'
import { dashboardBookingInput } from '../../../../../shared/schemas/booking'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { limitBookingWrites } from '../../../../modules/bookings/limits'
import { createDashboardBooking } from '../../../../modules/bookings/create'

export default defineBusinessHandler('bookings:write', async ({ event, ctx, businessId, role, user }) => {
  await limitBookingWrites(ctx, businessId)
  const input = await readBody(event, dashboardBookingInput)
  const booking = await createDashboardBooking(ctx, { businessId, role, userId: user.id }, input)
  setResponseStatus(event, 201)
  return booking
})
