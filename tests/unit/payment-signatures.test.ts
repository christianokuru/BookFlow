import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { isFlutterwaveSignatureValid, isFlutterwaveV3HashValid, isPaystackSignatureValid } from '../../server/modules/payments/providers/signatures'

const secret = 'sk_test_example'
const body = '{"event":"charge.success","data":{"reference":"bf-1","amount":500000,"customer":{"first_name":"Zoë"}}}'

describe('isPaystackSignatureValid', () => {
  const signature = createHmac('sha512', secret).update(body).digest('hex')

  it('matches a known HMAC-SHA512 vector (RFC 4231, case 2)', () => {
    expect(isPaystackSignatureValid(
      'what do ya want for nothing?',
      '164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737',
      'Jefe'
    )).toBe(true)
  })
  it('accepts the exact raw body, including non-ASCII characters', () => {
    expect(isPaystackSignatureValid(body, signature, secret)).toBe(true)
  })
  it.each([
    ['a changed amount', body.replace('500000', '500001'), signature, secret],
    ['a re-serialised body', JSON.stringify(JSON.parse(body), null, 1), signature, secret],
    ['another key', body, signature, 'sk_test_other'],
    ['a missing header', body, null, secret],
    ['a truncated signature', body, signature.slice(0, -2), secret],
    ['an unconfigured key', body, createHmac('sha512', '').update(body).digest('hex'), '']
  ])('rejects %s', (_case, raw, header, key) => {
    expect(isPaystackSignatureValid(raw, header, key)).toBe(false)
  })
})

describe('isFlutterwaveSignatureValid (v4)', () => {
  const signature = createHmac('sha256', secret).update(body).digest('base64')

  it('matches a known HMAC-SHA256 vector (RFC 4231, case 2)', () => {
    const expected = Buffer.from('5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843', 'hex').toString('base64')
    expect(isFlutterwaveSignatureValid('what do ya want for nothing?', expected, 'Jefe')).toBe(true)
  })
  it('accepts an authentic body and rejects a changed one', () => {
    expect(isFlutterwaveSignatureValid(body, signature, secret)).toBe(true)
    expect(isFlutterwaveSignatureValid(body.replace('bf-1', 'bf-2'), signature, secret)).toBe(false)
  })
  it('does not accept the secret itself, a missing header or a missing secret', () => {
    expect(isFlutterwaveSignatureValid(body, secret, secret)).toBe(false)
    expect(isFlutterwaveSignatureValid(body, null, secret)).toBe(false)
    expect(isFlutterwaveSignatureValid(body, signature, '')).toBe(false)
  })
})

describe('isFlutterwaveV3HashValid', () => {
  it('accepts only the configured secret hash', () => {
    expect(isFlutterwaveV3HashValid(secret, secret)).toBe(true)
    expect(isFlutterwaveV3HashValid('guess', secret)).toBe(false)
    expect(isFlutterwaveV3HashValid(null, secret)).toBe(false)
    expect(isFlutterwaveV3HashValid('', '')).toBe(false)
  })
})
