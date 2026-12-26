import { withAppContext } from '../../lib/context'
import { resolveEnv, type CloudflareEnv } from '../../lib/env'
import { runNotificationCycle } from '../../modules/notifications/cycle'

export default defineTask({
  meta: { name: 'notifications:dispatch', description: 'Queue due reminders and send pending emails' },
  run: async ({ context }) => {
    const bindings = (context as { cloudflare?: { env?: CloudflareEnv } }).cloudflare?.env
    return { result: await withAppContext(resolveEnv(bindings), runNotificationCycle) }
  }
})
