import { vendorPlanInput } from '../../../../../shared/schemas/admin'
import { defineOperatorHandler, readBody, uuidParam } from '../../../../lib/http'
import { setPlan } from '../../../../modules/admin/actions'

export default defineOperatorHandler(async ({ event, ctx, user }) => {
  const target = { businessId: uuidParam(event, 'businessId', 'Vendor'), operatorId: user.id }
  return setPlan(ctx, target, await readBody(event, vendorPlanInput))
})
