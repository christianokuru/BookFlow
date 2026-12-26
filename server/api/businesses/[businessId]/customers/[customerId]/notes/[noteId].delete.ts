import { defineBusinessHandler, uuidParam } from '../../../../../../lib/http'
import { deleteCustomerNote } from '../../../../../../modules/customers/service'

export default defineBusinessHandler('customers:write', async ({ event, ctx, businessId, user, role }) => {
  const customerId = uuidParam(event, 'customerId', 'Customer')
  await deleteCustomerNote(ctx, businessId, customerId, uuidParam(event, 'noteId', 'Note'), { userId: user.id, role })
  return null
})
