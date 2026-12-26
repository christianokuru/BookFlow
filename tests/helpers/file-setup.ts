import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { afterAll, inject } from 'vitest'

/** Gives every test file a private database, so files can run in parallel and assert on global state. */
const name = `${inject('templateDb')}_${randomUUID().slice(0, 8)}`
const admin = new pg.Client({ connectionString: inject('adminUrl') })
await admin.connect()
await admin.query(`CREATE DATABASE ${name} TEMPLATE ${inject('templateDb')}`)

const url = new URL(inject('adminUrl'))
url.pathname = `/${name}`
process.env.TEST_FILE_DATABASE_URL = url.href

afterAll(async () => {
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
  await admin.end()
})
