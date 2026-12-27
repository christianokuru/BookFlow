import { defineBusinessHandler } from '../../../../lib/http'
import { getVerification } from '../../../../modules/verification/service'

export default defineBusinessHandler('verification:manage', ({ ctx, businessId }) => getVerification(ctx, businessId))
