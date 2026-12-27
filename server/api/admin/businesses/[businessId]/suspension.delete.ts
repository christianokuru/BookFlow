import { defineOperatorHandler, uuidParam } from '../../../../lib/http'
import { setSuspension } from '../../../../modules/admin/actions'

export default defineOperatorHandler(async ({ event, ctx, user }) => {
  const target = { businessId: uuidParam(event, 'businessId', 'Vendor'), operatorId: user.id }
  return setSuspension(ctx, target, null)
})
