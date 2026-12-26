import { defineBusinessHandler } from '../../../../lib/http'
import { getSubscription } from '../../../../modules/billing/service'

export default defineBusinessHandler('billing:read', ({ ctx, businessId }) => getSubscription(ctx.db, businessId))
