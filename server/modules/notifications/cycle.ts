import { lt, sql } from 'drizzle-orm'
import { requestLimits } from '../../db/schema'
import type { AppContext } from '../../lib/context'
import { queuePlanReminders } from '../billing/reminders'
import { reconcileCheckouts } from '../checkout/settle'
import { dispatchEmails } from './dispatch'
import { queueDueReminders } from './outbox'
import { purgeUnsentPhotos } from '../verification/photos'

export type CycleResult = Record<'payments' | 'reminders' | 'planReminders' | 'emails' | 'photos' | 'cleanup', unknown>

/** Everything the cron runs. Steps are independent: one failing must not hold back the others. */
export async function runNotificationCycle(ctx: AppContext): Promise<CycleResult> {
  const step = async (name: string, run: () => Promise<unknown>) => {
    try {
      return await run()
    } catch (error) {
      console.error(`[cron] ${name} failed`, error)
      return 'failed'
    }
  }
  return {
    // First, so that a payment found now is announced in the same run.
    payments: await step('payments', () => reconcileCheckouts(ctx)),
    reminders: await step('reminders', () => queueDueReminders(ctx.db)),
    planReminders: await step('planReminders', () => queuePlanReminders(ctx.db)),
    emails: await step('emails', () => dispatchEmails(ctx, { limit: 200 })),
    photos: await step('photos', () => purgeUnsentPhotos(ctx.db)),
    cleanup: await step('cleanup', async () => {
      const { rowCount } = await ctx.db.delete(requestLimits).where(lt(requestLimits.resetAt, sql`now()`))
      return rowCount
    })
  }
}
