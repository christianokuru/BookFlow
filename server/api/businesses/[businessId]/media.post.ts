import { getRequestHeader, readRawBody, setResponseStatus } from 'h3'
import { defineBusinessHandler } from '../../../lib/http'
import { assertImageSize } from '../../../modules/media/service'
import { uploadServiceImage } from '../../../modules/services/service'

export default defineBusinessHandler('services:write', async ({ event, ctx, businessId, user }) => {
  assertImageSize(Number(getRequestHeader(event, 'content-length') ?? 0))
  const image = await uploadServiceImage(ctx, businessId, user.id, await readRawBody(event, false))
  setResponseStatus(event, 201)
  return image
})
