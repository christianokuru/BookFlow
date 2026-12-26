import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  isFlutterwaveSignatureValid, isFlutterwaveV3HashValid, isPaystackSignatureValid, isPaystackTimestampedSignatureValid
} from '../../server/modules/payments/providers/signatures'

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

describe('isPaystackTimestampedSignatureValid', () => {
  const webhookSecret = 'whsec_example'
  const now = 1_790_000_000_000
  const sign = (key = webhookSecret, seconds = now / 1000, content = body) =>
    `t=${seconds},v1=whk_1:${createHmac('sha512', key).update(`${seconds}.${content}`).digest('hex')}`
  const valid = (header: string | null, key = webhookSecret) => isPaystackTimestampedSignatureValid(body, header, key, now)

  it('accepts an authentic body, also while the secret is being rotated', () => {
    expect(valid(sign())).toBe(true)
    expect(valid(`${sign('whsec_old')},${sign().split(',')[1]}`)).toBe(true)
    expect(valid(sign(webhookSecret, now / 1000 - 299))).toBe(true)
  })
  it.each([
    ['another secret', sign('whsec_other')],
    ['another body', sign(webhookSecret, now / 1000, `${body} `)],
    ['a replay', sign(webhookSecret, now / 1000 - 301)],
    ['a changed time', sign().replace(/t=\d+/, `t=${now / 1000 - 1}`)],
    ['no time', sign().split(',')[1]!],
    ['nothing', null],
    ['rubbish', 't=,v1=']
  ])('rejects %s', (_case, header) => expect(valid(header)).toBe(false))
  it('rejects everything while no secret is configured', () => expect(valid(sign(''), '')).toBe(false))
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
