import { setResponseStatus } from 'h3'
import { recordRefundInput } from '../../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../lib/http'
import { recordRefund } from '../../../../../modules/payments/service'

export default defineBusinessHandler('payments:write', async ({ event, ctx, businessId, user }) => {
  const paymentId = uuidParam(event, 'id', 'Payment')
  const input = await readBody(event, recordRefundInput)
  const payment = await recordRefund(ctx, { businessId, userId: user.id, paymentId, input })
  setResponseStatus(event, 201)
  return payment
})
