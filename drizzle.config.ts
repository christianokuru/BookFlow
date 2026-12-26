import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: ['./server/db/schema/auth.ts', './server/db/schema/app.ts'],
  out: './server/db/migrations',
  // Migrations use the direct (unpooled) Neon URL, never Hyperdrive.
  dbCredentials: { url: process.env.DATABASE_URL ?? '' }
})
