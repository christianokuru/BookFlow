import { dashboardAvailabilityQuery } from '../../../../shared/schemas/booking'
import { defineBusinessHandler, readQuery } from '../../../lib/http'
import { getDashboardAvailability } from '../../../modules/availability/service'

export default defineBusinessHandler('bookings:read', async ({ event, ctx, businessId }) =>
  getDashboardAvailability(ctx, businessId, readQuery(event, dashboardAvailabilityQuery)))
