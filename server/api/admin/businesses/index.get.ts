import { vendorListQuery } from '../../../../shared/schemas/admin'
import { defineOperatorHandler, readQuery } from '../../../lib/http'
import { listVendors } from '../../../modules/admin/vendors'

export default defineOperatorHandler(async ({ event, ctx }) => listVendors(ctx.db, readQuery(event, vendorListQuery)))
