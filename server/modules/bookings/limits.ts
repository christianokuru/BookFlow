import type { AppContext } from '../../lib/context'
import { enforceLimit } from '../../lib/rate-limit'

/**
 * Booking changes send email to addresses the business typed in. The cap is far above a busy
 * day's work but stops a throwaway account from using BookFlow to send spam.
 */
export const limitBookingWrites = (ctx: AppContext, businessId: string) =>
  enforceLimit(ctx.db, 'booking-write', businessId, 200, 3600)
