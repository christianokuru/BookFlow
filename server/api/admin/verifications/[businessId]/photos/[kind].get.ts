import { getRouterParam, setResponseHeaders } from 'h3'
import { VERIFICATION_PHOTOS } from '../../../../../../shared/utils/constants'
import { notFound } from '../../../../../lib/errors'
import { defineOperatorHandler, uuidParam } from '../../../../../lib/http'
import { openPhoto } from '../../../../../modules/verification/photos'

/** The only way an identity photo leaves the server. `Cache-Control: no-store` comes from the security middleware. */
export default defineOperatorHandler(async ({ event, ctx }) => {
  const kind = VERIFICATION_PHOTOS.find(photo => photo === getRouterParam(event, 'kind'))
  if (!kind) throw notFound('Photo')
  const { contentType, data } = await openPhoto(ctx, uuidParam(event, 'businessId', 'Photo'), kind)
  setResponseHeaders(event, { 'Content-Type': contentType, 'Content-Security-Policy': 'default-src \'none\'' })
  return data
})
