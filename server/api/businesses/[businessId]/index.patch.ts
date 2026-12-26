import { updateBusinessInput } from '../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../lib/http'
import { updateBusiness } from '../../../modules/business/service'

export default defineBusinessHandler('business:update', async ({ event, ctx, businessId }) => {
  return updateBusiness(ctx, businessId, await readBody(event, updateBusinessInput))
})
