import { defineOperatorHandler } from '../../lib/http'
import { getOverview } from '../../modules/admin/overview'

export default defineOperatorHandler(({ ctx }) => getOverview(ctx))
