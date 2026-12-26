import { setResponseStatus } from 'h3'
import { customerNoteInput } from '../../../../../../../shared/schemas/customer'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../../../lib/http'
import { addCustomerNote } from '../../../../../../modules/customers/service'

export default defineBusinessHandler('customers:write', async ({ event, ctx, businessId, user, role }) => {
  const customerId = uuidParam(event, 'customerId', 'Customer')
  const { body } = await readBody(event, customerNoteInput)
  const note = await addCustomerNote(ctx, businessId, customerId, body, { userId: user.id, role, name: user.name })
  setResponseStatus(event, 201)
  return note
})
