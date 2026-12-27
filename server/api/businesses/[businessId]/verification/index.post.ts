import { verificationInput } from '../../../../../shared/schemas/verification'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { enforceLimit } from '../../../../lib/rate-limit'
import { submitVerification } from '../../../../modules/verification/service'

export default defineBusinessHandler('verification:manage', async ({ event, ctx, businessId, user }) => {
  const input = await readBody(event, verificationInput)
  await enforceLimit(ctx.db, 'verification-submit', businessId, 10, 86_400)
  return submitVerification(ctx, { businessId, userId: user.id }, input)
})
