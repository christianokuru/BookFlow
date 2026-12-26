import { bankAccountInput } from '../../../../../shared/schemas/payment'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { resolveBankAccount } from '../../../../modules/payouts/service'

export default defineBusinessHandler('payouts:write', async ({ event, ctx, user }) =>
  resolveBankAccount(ctx, user.id, await readBody(event, bankAccountInput)))
