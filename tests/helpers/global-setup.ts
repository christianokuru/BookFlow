import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import type { TestProject } from 'vitest/node'

declare module 'vitest' {
  export interface ProvidedContext { adminUrl: string, templateDb: string }
}

/** Migrates one template database per run. Each test file then works on its own copy (file-setup.ts). */
export default async function setup(project: TestProject) {
  const adminUrl = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/postgres'
  const templateDb = `bookflow_test_${process.pid}_${Date.now()}`
  const admin = new pg.Client({ connectionString: adminUrl })
  await admin.connect()
  await admin.query(`CREATE DATABASE ${templateDb}`)

  const url = new URL(adminUrl)
  url.pathname = `/${templateDb}`
  const client = new pg.Client({ connectionString: url.href })
  await client.connect()
  await migrate(drizzle({ client }), { migrationsFolder: 'server/db/migrations' })
  // Postgres refuses to copy a database that has open connections.
  await client.end()

  project.provide('adminUrl', adminUrl)
  project.provide('templateDb', templateDb)
  return async () => {
    await admin.query(`DROP DATABASE IF EXISTS ${templateDb} WITH (FORCE)`)
    await admin.end()
  }
}
