import { changeStatusInput } from '../../../../../../shared/schemas/booking'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../lib/http'
import { limitBookingWrites } from '../../../../../modules/bookings/limits'
import { changeStatus } from '../../../../../modules/bookings/change'
import { getBookingDetail } from '../../../../../modules/bookings/queries'

export default defineBusinessHandler('bookings:write', async ({ event, ctx, businessId, role, user }) => {
  await limitBookingWrites(ctx, businessId)
  const bookingId = uuidParam(event, 'id', 'Booking')
  const { status, reason } = await readBody(event, changeStatusInput)
  await changeStatus(ctx, { businessId, bookingId, actor: { type: 'member', userId: user.id }, status, reason, now: new Date() })
  return getBookingDetail(ctx, { businessId, role }, bookingId)
})
