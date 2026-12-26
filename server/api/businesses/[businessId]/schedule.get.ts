import { defineBusinessHandler } from '../../../lib/http'
import { getSchedule } from '../../../modules/schedule/service'

export default defineBusinessHandler('schedule:read', ({ ctx, businessId }) => getSchedule(ctx.db, businessId))
