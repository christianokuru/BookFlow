import { defineBusinessHandler } from '../../../../lib/http'
import { listBlockedPeriods } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:read', ({ ctx, businessId }) => listBlockedPeriods(ctx, businessId))
