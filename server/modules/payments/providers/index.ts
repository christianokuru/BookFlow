import type { AppEnv } from '../../../lib/env'
import { AppError } from '../../../lib/errors'
import { createPaystack } from './paystack'
import type { PaymentProvider } from './types'

/** The gateway new checkouts use, or null when none is configured. Add Flutterwave and Stripe here. */
export function findGateway(env: AppEnv): PaymentProvider | null {
  return env.paystackSecretKey ? createPaystack({ ...env, paystackSecretKey: env.paystackSecretKey }) : null
}

export function requireGateway(env: AppEnv): PaymentProvider {
  const gateway = findGateway(env)
  if (!gateway) throw new AppError('CONFLICT', 'Online payment is not available yet.')
  return gateway
}
