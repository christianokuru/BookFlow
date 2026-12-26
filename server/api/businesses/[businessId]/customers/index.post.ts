import { setResponseStatus } from 'h3'
import { customerInput } from '../../../../../shared/schemas/customer'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { createCustomer } from '../../../../modules/customers/service'

export default defineBusinessHandler('customers:write', async ({ event, ctx, businessId, user, role }) => {
  const input = await readBody(event, customerInput)
  const customer = await createCustomer(ctx, businessId, input, { userId: user.id, role })
  setResponseStatus(event, 201)
  return customer
})
