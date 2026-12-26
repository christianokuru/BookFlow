import { defineBusinessHandler } from '../../../../lib/http'
import { withdrawPlanChange } from '../../../../modules/billing/service'

export default defineBusinessHandler('billing:write', ({ ctx, businessId }) => withdrawPlanChange(ctx, businessId))
