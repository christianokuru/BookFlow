import { adminPaymentsQuery } from '../../../shared/schemas/admin'
import { defineOperatorHandler, readQuery } from '../../lib/http'
import { listAdminPayments } from '../../modules/admin/income'

export default defineOperatorHandler(async ({ event, ctx }) => listAdminPayments(ctx.db, readQuery(event, adminPaymentsQuery)))
