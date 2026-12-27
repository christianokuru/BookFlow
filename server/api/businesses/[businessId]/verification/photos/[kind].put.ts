import { getRequestHeader, getRouterParam, readRawBody } from 'h3'
import { VERIFICATION_PHOTOS } from '../../../../../../shared/utils/constants'
import { notFound } from '../../../../../lib/errors'
import { defineBusinessHandler } from '../../../../../lib/http'
import { enforceLimit } from '../../../../../lib/rate-limit'
import { assertImageSize } from '../../../../../modules/media/service'
import { uploadPhoto } from '../../../../../modules/verification/service'

export default defineBusinessHandler('verification:manage', async ({ event, ctx, businessId }) => {
  const kind = VERIFICATION_PHOTOS.find(photo => photo === getRouterParam(event, 'kind'))
  if (!kind) throw notFound('Photo')
  assertImageSize(Number(getRequestHeader(event, 'content-length') ?? 0))
  await enforceLimit(ctx.db, 'verification-photo', businessId, 30, 3600)
  return uploadPhoto(ctx, { businessId, kind, bytes: await readRawBody(event, false) })
})
