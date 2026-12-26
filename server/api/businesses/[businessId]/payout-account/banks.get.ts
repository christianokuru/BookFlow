import { defineBusinessHandler } from '../../../../lib/http'
import { listBanks } from '../../../../modules/payouts/service'

export default defineBusinessHandler('payouts:write', ({ ctx }) => listBanks(ctx))
