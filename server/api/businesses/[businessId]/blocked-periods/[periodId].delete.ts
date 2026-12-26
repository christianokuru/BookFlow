import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { deleteBlockedPeriod } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:write', async ({ event, ctx, businessId }) => {
  await deleteBlockedPeriod(ctx, businessId, uuidParam(event, 'periodId', 'Blocked period'))
  return null
})
