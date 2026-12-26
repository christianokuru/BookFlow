import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import * as schema from './schema'

/**
 * Sockets cannot outlive a request on Workers, so each request gets its own small
 * pool (see server/lib/context.ts). Hyperdrive keeps the real connections to Neon warm.
 */
export function createDb(connectionString: string, max = 4) {
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 10_000 })
  let closing = false
  // workerd reports our own shutdown as a socket error; only unexpected ones matter.
  pool.on('error', (error) => {
    if (!closing) console.error('[db] idle client error', error.message)
  })
  return {
    db: drizzle({ client: pool, schema }),
    close: () => {
      closing = true
      return pool.end()
    }
  }
}

export type Db = ReturnType<typeof createDb>['db']
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]
/** Accepts either a plain connection or an open transaction. */
export type Executor = Db | Tx
