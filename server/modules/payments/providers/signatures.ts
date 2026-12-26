import { createHmac } from 'node:crypto'
import { safeEqual } from '../../../lib/crypto'

/** Paystack: `x-paystack-signature` is the hex HMAC-SHA512 of the raw body, keyed with the secret key. */
export function isPaystackSignatureValid(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature || !secretKey) return false
  return safeEqual(signature, createHmac('sha512', secretKey).update(rawBody).digest('hex'))
}

/**
 * Flutterwave v4: `flutterwave-signature` is the base64 HMAC-SHA256 of the raw body, keyed with the
 * secret hash from the dashboard.
 */
export function isFlutterwaveSignatureValid(rawBody: string, signature: string | null, secretHash: string): boolean {
  if (!signature || !secretHash) return false
  return safeEqual(signature, createHmac('sha256', secretHash).update(rawBody).digest('base64'))
}

/**
 * Flutterwave v3: `verif-hash` is the secret hash itself. It proves the sender but not the content,
 * so a v3 payload must never be trusted without verifying the transaction through the API.
 */
export function isFlutterwaveV3HashValid(header: string | null, secretHash: string): boolean {
  if (!header || !secretHash) return false
  return safeEqual(header, secretHash)
}
