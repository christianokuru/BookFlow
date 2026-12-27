import { defineOperatorHandler, uuidParam } from '../../../../lib/http'
import { getVendor } from '../../../../modules/admin/vendors'

export default defineOperatorHandler(async ({ event, ctx }) => getVendor(ctx, uuidParam(event, 'businessId', 'Vendor')))
