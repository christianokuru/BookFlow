import { defineOperatorHandler } from '../../../lib/http'
import { listReviews } from '../../../modules/verification/review'

export default defineOperatorHandler(({ ctx }) => listReviews(ctx))
