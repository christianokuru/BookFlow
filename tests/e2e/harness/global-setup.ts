import { writeFileSync } from 'node:fs'
import { createDatabase } from './database'
import { OPERATOR_EMAIL } from './operator'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from './paystack'
import { startFakeResend } from './resend'
import { startWorker } from './worker'

/** Known to the tests so they can sign webhooks. Only ever valid for this run's Worker. */
const WEBHOOK_SECRET = `whsec_${Buffer.from('e2e-webhook-secret-e2e').toString('base64')}`

/** Starts database, mail server and Worker. Playwright calls the returned function when the run ends. */
export default async function globalSetup() {
  const cleanup: (() => Promise<void>)[] = []
  const teardown = async () => {
    for (const step of cleanup.splice(0).reverse()) await step()
  }
  try {
    const database = await createDatabase()
    cleanup.push(database.drop)
    const resend = await startFakeResend()
    cleanup.push(resend.close)
    const paystack = await startFakePaystack()
    cleanup.push(paystack.close)
    const worker = await startWorker({
      databaseUrl: database.url,
      vars: {
        BETTER_AUTH_SECRET: 'e2e-auth-secret-e2e-auth-secret-0001',
        BOOKING_LINK_SECRET: 'e2e-link-secret-e2e-link-secret-0001',
        EMAIL_FROM: 'BookFlow <bookings@bookflow.test>',
        RESEND_API_KEY: 'test',
        RESEND_BASE_URL: resend.url,
        RESEND_WEBHOOK_SECRET: WEBHOOK_SECRET,
        GOOGLE_CLIENT_ID: 'e2e-client',
        GOOGLE_CLIENT_SECRET: 'e2e-google-secret',
        OPERATOR_EMAILS: OPERATOR_EMAIL,
        PAYSTACK_SECRET_KEY,
        PAYSTACK_BASE_URL: paystack.url
      }
    })
    cleanup.push(async () => {
      await worker.stop()
      if (process.env.E2E_WORKER_LOG) writeFileSync(process.env.E2E_WORKER_LOG, worker.log())
    })
    // Test workers are started after this and inherit the environment.
    Object.assign(process.env, {
      E2E_BASE_URL: worker.url,
      E2E_DATABASE_URL: database.url,
      E2E_RESEND_URL: resend.url,
      E2E_WEBHOOK_SECRET: WEBHOOK_SECRET
    })
  } catch (error) {
    await teardown()
    throw error
  }
  return teardown
}
