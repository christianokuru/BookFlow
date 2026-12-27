import { defineBusinessHandler } from '../../../../lib/http'
import { enforceLimit } from '../../../../lib/rate-limit'
import { startVerificationCheckout } from '../../../../modules/checkout/start'

export default defineBusinessHandler('verification:manage', async ({ ctx, businessId, user }) => {
  await enforceLimit(ctx.db, 'verification-checkout', businessId, 20, 3600)
  return startVerificationCheckout(ctx, { businessId, email: user.email })
})
