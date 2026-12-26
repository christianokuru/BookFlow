import { defineBusinessHandler } from '../../../../lib/http'
import { listServices } from '../../../../modules/services/service'

export default defineBusinessHandler('services:read', ({ ctx, businessId }) => listServices(ctx, businessId))
