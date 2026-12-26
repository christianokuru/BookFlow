import { analyticsQuery } from '../../../../shared/schemas/payment'
import { defineBusinessHandler, readQuery } from '../../../lib/http'
import { getAnalytics } from '../../../modules/analytics/service'

export default defineBusinessHandler('analytics:read', async ({ event, ctx, businessId }) =>
  getAnalytics(ctx.db, businessId, readQuery(event, analyticsQuery)))
