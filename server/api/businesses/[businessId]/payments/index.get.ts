import { paymentListQuery } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readQuery } from '../../../../lib/http'
import { listPayments } from '../../../../modules/payments/service'

export default defineBusinessHandler('payments:read', async ({ event, ctx, businessId }) =>
  listPayments(ctx.db, businessId, readQuery(event, paymentListQuery)))
