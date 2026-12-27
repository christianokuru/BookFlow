import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto'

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

const IV_BYTES = 12
const TAG_BYTES = 16
const sealingKey = (secret: string) => Buffer.from(hkdfSync('sha256', secret, '', 'bookflow-seal', 32))

/** Encrypts (AES-256-GCM) so that a copy of the database alone reveals nothing. `context` must be the same to open it. */
export function seal(data: Uint8Array, secret: string, context: string): Uint8Array {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', sealingKey(secret), iv).setAAD(Buffer.from(context))
  const sealed = Buffer.concat([cipher.update(data), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), sealed])
}

/** Throws when the data was altered, belongs to another context or was sealed with another secret. */
export function unseal(sealed: Uint8Array, secret: string, context: string): Uint8Array {
  const bytes = Buffer.from(sealed)
  const decipher = createDecipheriv('aes-256-gcm', sealingKey(secret), bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES })
    .setAAD(Buffer.from(context)).setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES))
  return Buffer.concat([decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)), decipher.final()])
}
