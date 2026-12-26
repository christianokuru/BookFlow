import { defineBusinessHandler } from '../../../lib/http'
import { getSettings } from '../../../modules/business/service'

export default defineBusinessHandler('business:read', ({ ctx, businessId }) => getSettings(ctx, businessId))
