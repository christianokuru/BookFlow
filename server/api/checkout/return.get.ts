import { getQuery, sendRedirect } from 'h3'
import { defineApiHandler } from '../../lib/http'
import { enforceEdgeLimit } from '../../lib/rate-limit'
import { resolveReturn } from '../../modules/checkout/settle'

/** The gateway sends payers here. Nothing in the address is believed: the outcome is asked from the gateway. */
export default defineApiHandler(async ({ event, ctx }) => {
  await enforceEdgeLimit(event, 'checkout-return')
  const { reference } = getQuery(event)
  return sendRedirect(event, typeof reference === 'string' ? await resolveReturn(ctx, reference) : '/')
})
