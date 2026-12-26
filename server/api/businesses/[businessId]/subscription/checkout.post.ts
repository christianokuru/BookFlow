import { changePlanInput } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { enforceLimit } from '../../../../lib/rate-limit'
import { startPlanCheckout } from '../../../../modules/checkout/start'

export default defineBusinessHandler('billing:write', async ({ event, ctx, businessId, user }) => {
  const { planId } = await readBody(event, changePlanInput)
  await enforceLimit(ctx.db, 'plan-checkout', businessId, 20, 3600)
  return startPlanCheckout(ctx, { businessId, planId, email: user.email })
})
