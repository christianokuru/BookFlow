import { z } from 'zod'
import type { PaymentMethod } from '../../../../shared/utils/constants'
import type { AppEnv } from '../../../lib/env'
import { AppError } from '../../../lib/errors'
import { isPaystackSignatureValid, isPaystackTimestampedSignatureValid } from './signatures'
import type { PaymentProvider, VerifiedCharge } from './types'

const TIMEOUT_MS = 10_000

const charge = z.object({
  reference: z.string(),
  status: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  channel: z.string().nullish(),
  paid_at: z.string().nullish()
})
const chargeEvent = z.object({ event: z.literal('charge.success'), data: z.object({ reference: z.string() }) })

/** `abandoned` only means "not finished yet": the page can still be paid, so nothing is ever closed because of it. */
const STATUS: Record<string, VerifiedCharge['status']> = {
  success: 'succeeded', ongoing: 'pending', pending: 'pending', processing: 'pending', queued: 'pending'
}
const METHOD: Record<string, PaymentMethod> = { card: 'card', bank: 'bank_transfer', bank_transfer: 'bank_transfer' }

/** Paystack understood the request and refused it. The message is for logs, not for customers. */
class PaystackRejection extends Error {}

export function createPaystack(env: AppEnv & { paystackSecretKey: string }): PaymentProvider {
  async function call<S extends z.ZodType>(method: 'GET' | 'POST' | 'PUT', path: string, data: S, body?: object): Promise<z.output<S>> {
    let response: Response
    let json: unknown
    try {
      response = await fetch(`${env.paystackBaseUrl}${path}`, {
        method,
        headers: { authorization: `Bearer ${env.paystackSecretKey}`, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      json = await response.json()
    } catch (error) {
      throw unavailable(method, path, error instanceof Error ? error.message : 'no answer')
    }
    const { message } = z.object({ message: z.string().catch('') }).catch({ message: '' }).parse(json)
    // A wrong key or too many requests is our problem, not something the customer entered.
    if (response.status >= 500 || [401, 403, 429].includes(response.status)) throw unavailable(method, path, `${response.status} ${message}`)
    if (!response.ok) throw new PaystackRejection(message)
    const parsed = data.safeParse((json as { data?: unknown } | null)?.data)
    if (!parsed.success) throw unavailable(method, path, 'unexpected answer')
    return parsed.data
  }

  return {
    name: 'paystack',
    isTest: env.paystackSecretKey.startsWith('sk_test_'),
    payoutCurrencies: ['NGN'],

    async initialize({ reference, amountMinor, currency, customerEmail, returnUrl, cancelUrl, split }) {
      const { authorization_url: checkoutUrl } = await call('POST', '/transaction/initialize', z.object({ authorization_url: z.url({ protocol: /^https?$/ }) }), {
        reference,
        amount: amountMinor,
        currency,
        email: customerEmail,
        callback_url: returnUrl,
        metadata: JSON.stringify({ cancel_action: cancelUrl }),
        // `transaction_charge` is BookFlow's flat share; the business bears Paystack's own fee.
        ...(split && { subaccount: split.subaccountCode, transaction_charge: split.platformFeeMinor, bearer: 'subaccount' })
      }).catch(logRejection('initialize'))
      return { checkoutUrl }
    },

    async verify(reference) {
      const data = await call('GET', `/transaction/verify/${encodeURIComponent(reference)}`, charge).catch(logRejection('verify'))
      return {
        provider: 'paystack',
        // Paystack's answer, not our question, so that a mix-up is caught when settling.
        reference: data.reference,
        status: STATUS[data.status] ?? 'failed',
        amountMinor: data.amount,
        currency: data.currency,
        method: METHOD[data.channel ?? ''] ?? 'other',
        paidAt: data.paid_at && !Number.isNaN(Date.parse(data.paid_at)) ? new Date(data.paid_at) : null
      }
    },

    parseWebhook(rawBody, headers) {
      // Paystack is replacing the first header with the second; accounts send either or both.
      const authentic = isPaystackTimestampedSignatureValid(rawBody, headers.get('paystack-signature'), env.paystackWebhookSecret ?? '')
        || isPaystackSignatureValid(rawBody, headers.get('x-paystack-signature'), env.paystackSecretKey)
      if (!authentic) throw new AppError('UNAUTHENTICATED', 'Invalid signature.')
      let body: unknown
      try {
        body = JSON.parse(rawBody)
      } catch {
        return null
      }
      const event = chargeEvent.safeParse(body)
      return event.success ? { reference: event.data.data.reference } : null
    },

    async listBanks() {
      const banks = await call('GET', '/bank?country=nigeria&currency=NGN&perPage=100', z.array(z.object({ code: z.string(), name: z.string() }))).catch(logRejection('list banks'))
      // Some banks are listed twice under one code.
      return [...new Map(banks.map(({ code, name }) => [code, { code, name }])).values()].sort((a, b) => a.name.localeCompare(b.name))
    },

    async resolveAccount({ bankCode, accountNumber }) {
      try {
        const query = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode })
        const { account_name: accountName } = await call('GET', `/bank/resolve?${query}`, z.object({ account_name: z.string().min(1) }))
        return { accountName }
      } catch (error) {
        if (!(error instanceof PaystackRejection)) throw error
        const message = 'We could not find this account. Check the bank and the account number.'
        throw new AppError('VALIDATION_FAILED', message, { accountNumber: message })
      }
    },

    async saveSubaccount({ businessName, email, bankCode, accountNumber }, code) {
      const { subaccount_code } = await call(code ? 'PUT' : 'POST', code ? `/subaccount/${encodeURIComponent(code)}` : '/subaccount', z.object({ subaccount_code: z.string().min(1) }), {
        business_name: businessName,
        settlement_bank: bankCode,
        account_number: accountNumber,
        // The share of our main account. Every payment states a flat fee instead.
        percentage_charge: 0,
        primary_contact_email: email
      }).catch(logRejection('save subaccount'))
      return { code: subaccount_code }
    }
  }
}

function unavailable(method: string, path: string, reason: string): AppError {
  // Without the query: it holds an account number.
  console.error('[paystack]', method, path.split('?')[0]!.replace(/\/verify\/.*/, '/verify'), reason)
  return new AppError('GATEWAY_UNAVAILABLE', 'The payment service did not respond. Please try again in a moment.')
}

const logRejection = (action: string) => (error: unknown): never => {
  if (!(error instanceof PaystackRejection)) throw error
  console.error(`[paystack] could not ${action}:`, error.message)
  throw new AppError('GATEWAY_UNAVAILABLE', 'The payment service did not accept this request. Please try again later.')
}
