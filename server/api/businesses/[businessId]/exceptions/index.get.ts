import { defineBusinessHandler } from '../../../../lib/http'
import { listExceptions } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:read', ({ ctx, businessId }) => listExceptions(ctx, businessId))
