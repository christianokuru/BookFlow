import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { deleteStaff } from '../../../../modules/staff/service'

export default defineBusinessHandler('staff:write', async ({ event, ctx, businessId }) => {
  await deleteStaff(ctx, businessId, uuidParam(event, 'staffId', 'Staff member'))
  return null
})
