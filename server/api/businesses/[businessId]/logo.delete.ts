import { defineBusinessHandler } from '../../../lib/http'
import { removeLogo } from '../../../modules/business/service'

export default defineBusinessHandler('business:update', ({ ctx, businessId }) => removeLogo(ctx, businessId))
