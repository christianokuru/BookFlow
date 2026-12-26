import { getRequestHeader, readRawBody, setResponseStatus } from 'h3'
import { AppError } from '../../lib/errors'
import { defineApiHandler } from '../../lib/http'
import { applyResendEvent, verifySvixSignature } from '../../modules/notifications/webhook'

export default defineApiHandler(async ({ event, ctx }) => {
  const secret = ctx.env.resendWebhookSecret
  if (!secret) {
    setResponseStatus(event, 503)
    return { received: false }
  }
  // The signature covers the exact bytes, so verify before parsing.
  const raw = await readRawBody(event, 'utf8') ?? ''
  const valid = verifySvixSignature(raw, {
    id: getRequestHeader(event, 'svix-id'),
    timestamp: getRequestHeader(event, 'svix-timestamp'),
    signature: getRequestHeader(event, 'svix-signature')
  }, secret)
  if (!valid) throw new AppError('UNAUTHENTICATED', 'Invalid signature.')

  await applyResendEvent(ctx, JSON.parse(raw))
  return { received: true }
})
