import { customerInput } from '../../../../../../shared/schemas/customer'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../lib/http'
import { updateCustomer } from '../../../../../modules/customers/service'

export default defineBusinessHandler('customers:write', async ({ event, ctx, businessId, user, role }) => {
  const customerId = uuidParam(event, 'customerId', 'Customer')
  const input = await readBody(event, customerInput)
  return updateCustomer(ctx, businessId, customerId, input, { userId: user.id, role })
})
