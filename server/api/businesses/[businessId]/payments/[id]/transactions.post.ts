import { setResponseStatus } from 'h3'
import { recordPaymentInput } from '../../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../lib/http'
import { recordPayment } from '../../../../../modules/payments/service'

export default defineBusinessHandler('payments:write', async ({ event, ctx, businessId, user }) => {
  const paymentId = uuidParam(event, 'id', 'Payment')
  const input = await readBody(event, recordPaymentInput)
  const payment = await recordPayment(ctx, { businessId, userId: user.id, paymentId, input })
  setResponseStatus(event, 201)
  return payment
})
