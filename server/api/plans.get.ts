import { defineApiHandler } from '../lib/http'
import { listPlans } from '../modules/billing/service'

export default defineApiHandler(({ ctx }) => listPlans(ctx.db))
