import { setResponseHeaders } from 'h3'
import { defineApiHandler, uuidParam } from '../../lib/http'
import { getImage } from '../../modules/media/service'

/** Logos and service photos are public. An id always refers to the same bytes, so browsers may keep them forever. */
export default defineApiHandler(async ({ event, ctx }) => {
  const { contentType, data } = await getImage(ctx.db, uuidParam(event, 'id', 'Image'))
  setResponseHeaders(event, {
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'default-src \'none\''
  })
  return data
})
