import { planCheckoutInput } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { enforceLimit } from '../../../../lib/rate-limit'
import { startPlanCheckout } from '../../../../modules/checkout/start'

export default defineBusinessHandler('billing:write', async ({ event, ctx, businessId, user }) => {
  const { planId, months } = await readBody(event, planCheckoutInput)
  await enforceLimit(ctx.db, 'plan-checkout', businessId, 20, 3600)
  return startPlanCheckout(ctx, { businessId, planId, months, email: user.email })
})
