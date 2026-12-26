import type { PaymentProviderName } from '../../../../shared/utils/constants'

export type GatewayName = Exclude<PaymentProviderName, 'manual'>

export interface InitializeInput {
  /** Reference of the pending transaction created by `openProviderTransaction`. */
  reference: string
  amountMinor: number
  currency: string
  customerEmail: string
  returnUrl: string
}

/** What the gateway's own API says about a charge, converted to BookFlow's units. */
export interface VerifiedCharge {
  provider: GatewayName
  reference: string
  status: 'succeeded' | 'pending' | 'failed'
  amountMinor: number
  currency: string
  paidAt: Date | null
}

/**
 * One adapter per gateway. A webhook only says "look at this reference": `parseWebhook` authenticates
 * it, `verify` asks the gateway for the facts, and only those facts reach `settleProviderTransaction`.
 */
export interface PaymentProvider {
  readonly name: GatewayName
  /** Starts a hosted checkout and returns where to send the customer. */
  initialize: (input: InitializeInput) => Promise<{ checkoutUrl: string }>
  verify: (reference: string) => Promise<VerifiedCharge>
  /**
   * `rawBody` must be the exact body received, before JSON parsing. Returns null for events that do
   * not concern a charge; throws `UNAUTHENTICATED` when the signature is missing or wrong.
   */
  parseWebhook: (rawBody: string, headers: Headers) => { reference: string } | null
}
