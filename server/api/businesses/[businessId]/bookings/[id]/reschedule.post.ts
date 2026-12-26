import { rescheduleInput } from '../../../../../../shared/schemas/booking'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../lib/http'
import { limitBookingWrites } from '../../../../../modules/bookings/limits'
import { rescheduleBooking } from '../../../../../modules/bookings/change'
import { getBookingDetail } from '../../../../../modules/bookings/queries'

export default defineBusinessHandler('bookings:write', async ({ event, ctx, businessId, role, user }) => {
  await limitBookingWrites(ctx, businessId)
  const bookingId = uuidParam(event, 'id', 'Booking')
  const { startsAt, staffId } = await readBody(event, rescheduleInput)
  await rescheduleBooking(ctx, {
    businessId, bookingId, actor: { type: 'member', userId: user.id }, startsAt: new Date(startsAt), staffId, now: new Date()
  })
  return getBookingDetail(ctx, { businessId, role }, bookingId)
})
