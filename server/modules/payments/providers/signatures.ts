import { createHmac } from 'node:crypto'
import { safeEqual } from '../../../lib/crypto'

const TOLERANCE_SECONDS = 5 * 60

/**
 * Paystack's current scheme, `Paystack-Signature: t=<unix seconds>,v1=<key id>:<signature>`: the hex
 * HMAC-SHA512 of `<t>.<raw body>`, keyed with the whole `whsec_` secret. While a secret is being
 * rotated there is one `v1` per secret.
 */
export function isPaystackTimestampedSignatureValid(rawBody: string, header: string | null, secret: string, now = Date.now()): boolean {
  if (!header || !secret) return false
  const parts = header.split(',').map(part => part.trim())
  const timestamp = parts.find(part => part.startsWith('t='))?.slice(2) ?? ''
  if (!/^\d+$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false
  const expected = createHmac('sha512', secret).update(`${timestamp}.${rawBody}`).digest('hex')
  return parts.some(part => part.startsWith('v1=') && safeEqual(part.slice(part.lastIndexOf(':') + 1), expected))
}

/** Paystack's older scheme, being retired: `x-paystack-signature` is the hex HMAC-SHA512 of the raw body, keyed with the secret key. */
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
