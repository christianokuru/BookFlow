import { updateSettingsInput } from '../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../lib/http'
import { updateSettings } from '../../../modules/business/service'

export default defineBusinessHandler('business:update', async ({ event, ctx, businessId }) => {
  return updateSettings(ctx, businessId, await readBody(event, updateSettingsInput))
})
