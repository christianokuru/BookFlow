import { bankAccountInput } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { savePayoutAccount } from '../../../../modules/payouts/service'

export default defineBusinessHandler('payouts:write', async ({ event, ctx, businessId, user }) =>
  savePayoutAccount(ctx, { businessId, userId: user.id }, await readBody(event, bankAccountInput)))
