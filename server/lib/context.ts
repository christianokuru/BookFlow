import type { H3Event } from 'h3'
import { createDb, type Db } from '../db/client'
import { describeError } from './errors'
import { getCloudflareEnv, resolveEnv, type AppEnv } from './env'

/** Everything a service needs, independent of HTTP. Tests and cron build it directly. */
export interface AppContext {
  db: Db
  env: AppEnv
  /** Runs work after the response without delaying it (waitUntil on Workers). */
  defer: (task: () => Promise<unknown>) => void
}

interface RequestState { ctx: AppContext, close: () => Promise<void>, pending: Promise<unknown>[] }

/**
 * Keyed by event, not `event.context`: during SSR, nested API calls share the parent's
 * context object and must not close its pool.
 */
const states = new WeakMap<H3Event, RequestState>()

/** Lazily opens the per-request database pool; closed in server/plugins/context.ts. */
export function useAppContext(event: H3Event): AppContext {
  const existing = states.get(event)
  if (existing) return existing.ctx
  const env = resolveEnv(getCloudflareEnv(event))
  const { db, close } = createDb(env.databaseUrl)
  const pending: Promise<unknown>[] = []
  const ctx: AppContext = {
    db,
    env,
    defer: (task) => {
      pending.push(Promise.resolve().then(task).catch(error => console.error('[deferred]', describeError(error))))
    }
  }
  states.set(event, { ctx, close, pending })
  return ctx
}

/** Waits for deferred work, then releases the pool. */
export async function releaseAppContext(event: H3Event): Promise<void> {
  const state = states.get(event)
  if (!state) return
  states.delete(event)
  // Deferred tasks may themselves defer more work.
  for (let done = 0; done < state.pending.length;) {
    const batch = state.pending.slice(done)
    done = state.pending.length
    await Promise.all(batch)
  }
  await state.close()
}

/** Context for cron tasks and scripts. */
export async function withAppContext<T>(env: AppEnv, run: (ctx: AppContext) => Promise<T>): Promise<T> {
  const { db, close } = createDb(env.databaseUrl)
  const pending: Promise<unknown>[] = []
  try {
    const result = await run({ db, env, defer: task => void pending.push(task().catch(error => console.error('[deferred]', describeError(error)))) })
    await Promise.all(pending)
    return result
  } finally {
    await close()
  }
}
