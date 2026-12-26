import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * Capability token for the customer's "manage my booking" link: `<bookingId>.<hmac>`.
 * Stateless, so reminders sent weeks later can include the same link.
 */
export function createBookingToken(bookingId: string, secret: string): string {
  return `${bookingId}.${createHmac('sha256', secret).update(`booking:${bookingId}`).digest('base64url')}`
}

/** Returns the booking id, or null when the token was not issued by us. */
export function verifyBookingToken(token: string, secret: string): string | null {
  const bookingId = token.split('.')[0] ?? ''
  if (!UUID.test(bookingId)) return null
  return safeEqual(token, createBookingToken(bookingId, secret)) ? bookingId : null
}

/** Unambiguous alphabet (no 0/O, 1/I/L) for references read out over the phone. */
export function createBookingReference(): string {
  const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
  let out = ''
  while (out.length < 8) {
    for (const byte of randomBytes(12)) {
      if (byte < 248 && out.length < 8) out += alphabet[byte % alphabet.length]
    }
  }
  return `BF-${out}`
}
