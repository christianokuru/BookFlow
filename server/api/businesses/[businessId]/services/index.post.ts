import { setResponseStatus } from 'h3'
import { serviceInput } from '../../../../../shared/schemas/service'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { createService } from '../../../../modules/services/service'

export default defineBusinessHandler('services:write', async ({ event, ctx, businessId }) => {
  const service = await createService(ctx, businessId, await readBody(event, serviceInput))
  setResponseStatus(event, 201)
  return service
})
