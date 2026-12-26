import { getRequestHeader, readRawBody } from 'h3'
import { defineBusinessHandler } from '../../../lib/http'
import { setLogo } from '../../../modules/business/service'
import { assertImageSize } from '../../../modules/media/service'

export default defineBusinessHandler('business:update', async ({ event, ctx, businessId, user }) => {
  assertImageSize(Number(getRequestHeader(event, 'content-length') ?? 0))
  return setLogo(ctx, businessId, user.id, await readRawBody(event, false))
})
