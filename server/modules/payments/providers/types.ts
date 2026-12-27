import type { PaymentMethod, PaymentProviderName } from '../../../../shared/utils/constants'

export type GatewayName = Exclude<PaymentProviderName, 'manual'>

export interface InitializeInput {
  /** Our reference of the checkout. */
  reference: string
  amountMinor: number
  currency: string
  customerEmail: string
  /** The gateway appends the reference. */
  returnUrl: string
  cancelUrl: string
  /** Settles to a business, minus BookFlow's fee. Without it the money is BookFlow's own. */
  split?: { subaccountCode: string, platformFeeMinor: number }
}

/** What the gateway's own API says about a charge, converted to BookFlow's units. */
export interface VerifiedCharge {
  provider: GatewayName
  reference: string
  status: 'succeeded' | 'pending' | 'failed'
  amountMinor: number
  currency: string
  method: PaymentMethod
  paidAt: Date | null
}

export interface BankAccount { bankCode: string, accountNumber: string }

/**
 * One adapter per gateway. A webhook only says "look at this reference": `parseWebhook` authenticates
 * it, `verify` asks the gateway for the facts, and only those facts reach `settleCharge`.
 */
export interface PaymentProvider {
  readonly name: GatewayName
  /** Running on test keys: payments succeed but no money moves. */
  readonly isTest: boolean
  /** Currencies in which a business can receive payouts. */
  readonly payoutCurrencies: readonly string[]
  /** Starts a hosted checkout and returns where to send the customer. */
  initialize: (input: InitializeInput) => Promise<{ checkoutUrl: string }>
  verify: (reference: string) => Promise<VerifiedCharge>
  /**
   * `rawBody` must be the exact body received, before JSON parsing. Returns null for events that do
   * not concern a charge; throws `UNAUTHENTICATED` when the signature is missing or wrong.
   */
  parseWebhook: (rawBody: string, headers: Headers) => { reference: string } | null
  listBanks: () => Promise<{ code: string, name: string }[]>
  /** The name the bank has for an account, so the owner can check it before money goes there. */
  resolveAccount: (account: BankAccount) => Promise<{ accountName: string }>
  /** Creates or, given a code, changes the account a business is paid out to. */
  saveSubaccount: (input: BankAccount & { businessName: string, email: string }, code?: string) => Promise<{ code: string }>
}
