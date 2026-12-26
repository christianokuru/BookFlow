import { readRawBody, setResponseStatus } from 'h3'
import { AppError } from '../../lib/errors'
import { defineApiHandler } from '../../lib/http'
import { confirmCheckout } from '../../modules/checkout/settle'
import { findGateway } from '../../modules/payments/providers'

export default defineApiHandler(async ({ event, ctx }) => {
  const gateway = findGateway(ctx.env)
  if (gateway?.name !== 'paystack') {
    setResponseStatus(event, 503)
    return { received: false }
  }
  // The signature covers the exact bytes, so verify before parsing.
  const charge = gateway.parseWebhook(await readRawBody(event, 'utf8') ?? '', event.headers)
  try {
    if (charge) await confirmCheckout(ctx, charge.reference)
  } catch (error) {
    if (!(error instanceof AppError && error.code === 'CONFLICT')) throw error
    // Sending it again would not change the amount, so do not ask for retries.
    console.error('[checkout] charge does not match', charge?.reference)
  }
  return { received: true }
})
