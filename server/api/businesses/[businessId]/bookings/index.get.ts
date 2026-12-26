import { bookingListQuery } from '../../../../../shared/schemas/booking'
import { defineBusinessHandler, readQuery } from '../../../../lib/http'
import { listBookings } from '../../../../modules/bookings/queries'

export default defineBusinessHandler('bookings:read', async ({ event, ctx, businessId, role }) =>
  listBookings(ctx, { businessId, role }, readQuery(event, bookingListQuery)))
