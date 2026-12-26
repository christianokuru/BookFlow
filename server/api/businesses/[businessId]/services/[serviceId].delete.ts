import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { deleteService } from '../../../../modules/services/service'

export default defineBusinessHandler('services:write', async ({ event, ctx, businessId }) => {
  await deleteService(ctx, businessId, uuidParam(event, 'serviceId', 'Service'))
  return null
})
