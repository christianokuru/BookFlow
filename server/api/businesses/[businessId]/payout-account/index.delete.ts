import { defineBusinessHandler } from '../../../../lib/http'
import { removePayoutAccount } from '../../../../modules/payouts/service'

export default defineBusinessHandler('payouts:write', ({ ctx, businessId }) => removePayoutAccount(ctx, businessId))
