import { staffInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { createStaff } from '../../../../modules/staff/service'

export default defineBusinessHandler('staff:write', async ({ event, ctx, businessId }) => {
  return createStaff(ctx, businessId, await readBody(event, staffInput))
})
