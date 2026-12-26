import { reorderServicesInput } from '../../../../../shared/schemas/service'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { reorderServices } from '../../../../modules/services/service'

export default defineBusinessHandler('services:write', async ({ event, ctx, businessId }) => {
  await reorderServices(ctx, businessId, await readBody(event, reorderServicesInput))
  return null
})
