import { defineBusinessHandler } from '../../../../lib/http'
import { listStaff } from '../../../../modules/staff/service'

export default defineBusinessHandler('staff:read', ({ ctx, businessId }) => listStaff(ctx, businessId))
