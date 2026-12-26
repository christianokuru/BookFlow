import { defineBusinessHandler } from '../../../lib/http'
import { getBusiness } from '../../../modules/business/service'

export default defineBusinessHandler('business:read', ({ ctx, businessId }) => getBusiness(ctx, businessId))
