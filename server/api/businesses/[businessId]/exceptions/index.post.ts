import { exceptionInput } from '../../../../../shared/schemas/business'
import { defineBusinessHandler, readBody } from '../../../../lib/http'
import { saveException } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:write', async ({ event, ctx, businessId }) => {
  return saveException(ctx, businessId, await readBody(event, exceptionInput))
})
