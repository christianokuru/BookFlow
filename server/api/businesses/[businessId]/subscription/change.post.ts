import { changePlanInput } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { requestPlanChange } from '../../../../modules/billing/service'

export default defineBusinessHandler('billing:write', async ({ event, ctx, businessId }) => {
  const { planId } = await readBody(event, changePlanInput)
  return requestPlanChange(ctx, businessId, planId)
})
