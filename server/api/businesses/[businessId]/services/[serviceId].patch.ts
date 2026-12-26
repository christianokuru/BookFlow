import { updateServiceInput } from '../../../../../shared/schemas/service'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../lib/http'
import { updateService } from '../../../../modules/services/service'

export default defineBusinessHandler('services:write', async ({ event, ctx, businessId }) => {
  const serviceId = uuidParam(event, 'serviceId', 'Service')
  return updateService(ctx, businessId, serviceId, await readBody(event, updateServiceInput))
})
