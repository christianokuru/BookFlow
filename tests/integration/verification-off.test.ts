import { afterAll, expect, it } from 'vitest'
import { PAYSTACK_SECRET_KEY, startFakePaystack } from '../e2e/harness/paystack'
import { seedBusiness } from '../helpers/context'
import { createSecurityApp } from '../helpers/security-app'

const paystack = await startFakePaystack()
afterAll(paystack.close)
const { db, call, cookieFor } = await createSecurityApp({ PAYSTACK_SECRET_KEY, PAYSTACK_BASE_URL: paystack.url })

it('is not sold while nobody is there to review', async () => {
  const { businessId, owner } = await seedBusiness(db)
  const cookie = await cookieFor(owner.id)
  const path = `/api/businesses/${businessId}/verification`
  expect((await call('GET', path, { cookie })).json).toMatchObject({ available: false, status: 'none' })
  expect((await call('POST', `${path}/checkout`, { cookie })).status).toBe(409)
  expect(paystack.transactions.size).toBe(0)
  expect((await call('GET', '/api/admin/verifications', { cookie })).status).toBe(404)
})
