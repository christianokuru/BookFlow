import { blockedPeriodInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { createBlockedPeriod } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:write', async ({ event, ctx, businessId }) => {
  return createBlockedPeriod(ctx, businessId, await readBody(event, blockedPeriodInput))
})
