import { defineBusinessHandler, uuidParam } from '../../../../../lib/http'
import { getCustomer } from '../../../../../modules/customers/service'

export default defineBusinessHandler('customers:read', async ({ event, ctx, businessId, user, role }) => {
  return getCustomer(ctx, businessId, uuidParam(event, 'customerId', 'Customer'), { userId: user.id, role })
})
