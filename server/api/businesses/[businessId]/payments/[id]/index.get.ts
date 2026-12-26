import { defineBusinessHandler, uuidParam } from '../../../../../lib/http'
import { getPayment } from '../../../../../modules/payments/service'

export default defineBusinessHandler('payments:read', async ({ event, ctx, businessId }) =>
  getPayment(ctx.db, businessId, uuidParam(event, 'id', 'Payment')))
