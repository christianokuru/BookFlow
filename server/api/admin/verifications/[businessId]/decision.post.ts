import { verificationDecisionInput } from '../../../../../shared/schemas/verification'
import { defineOperatorHandler, readBody, uuidParam } from '../../../../lib/http'
import { decide } from '../../../../modules/verification/review'

export default defineOperatorHandler(async ({ event, ctx, user }) =>
  decide(ctx, { businessId: uuidParam(event, 'businessId', 'Verification'), operatorId: user.id }, await readBody(event, verificationDecisionInput)))
