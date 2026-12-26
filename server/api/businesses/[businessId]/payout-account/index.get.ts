import { defineBusinessHandler } from '../../../../lib/http'
import { getPayoutAccount } from '../../../../modules/payouts/service'

export default defineBusinessHandler('payouts:read', ({ ctx, businessId }) => getPayoutAccount(ctx, businessId))
