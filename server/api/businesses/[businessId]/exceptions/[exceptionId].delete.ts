import { defineBusinessHandler, uuidParam } from '../../../../lib/http'
import { deleteException } from '../../../../modules/schedule/service'

export default defineBusinessHandler('schedule:write', async ({ event, ctx, businessId }) => {
  await deleteException(ctx, businessId, uuidParam(event, 'exceptionId', 'Date'))
  return null
})
