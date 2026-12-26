/** Applies pending migrations over a direct Postgres connection. Usage: DATABASE_URL=... npm run db:migrate */
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error('DATABASE_URL is required (use the direct, unpooled Neon URL).')
  process.exit(1)
}

const client = new pg.Client({ connectionString })
await client.connect()
try {
  await migrate(drizzle({ client }), { migrationsFolder: new URL('../server/db/migrations', import.meta.url).pathname })
  console.info('Migrations applied.')
} finally {
  await client.end()
}
