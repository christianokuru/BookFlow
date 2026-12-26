import { weeklyScheduleInput } from '../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../lib/http'
import { replaceSchedule } from '../../../modules/schedule/service'

export default defineBusinessHandler('schedule:write', async ({ event, ctx, businessId }) => {
  return replaceSchedule(ctx, businessId, await readBody(event, weeklyScheduleInput))
})
