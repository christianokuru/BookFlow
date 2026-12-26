import { defineBusinessHandler, uuidParam } from '../../../../../lib/http'
import { getBookingDetail } from '../../../../../modules/bookings/queries'

export default defineBusinessHandler('bookings:read', async ({ event, ctx, businessId, role }) =>
  getBookingDetail(ctx, { businessId, role }, uuidParam(event, 'id', 'Booking')))
