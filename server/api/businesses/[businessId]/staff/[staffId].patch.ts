import { updateStaffInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody, uuidParam } from '../../../../lib/http'
import { updateStaff } from '../../../../modules/staff/service'

export default defineBusinessHandler('staff:write', async ({ event, ctx, businessId }) => {
  const staffId = uuidParam(event, 'staffId', 'Staff member')
  return updateStaff(ctx, businessId, staffId, await readBody(event, updateStaffInput))
})
