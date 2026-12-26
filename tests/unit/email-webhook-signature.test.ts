import { createHmac, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { verifySvixSignature } from '../../server/modules/notifications/webhook'

const key = randomBytes(24)
const secret = `whsec_${key.toString('base64')}`
const body = '{"type":"email.delivered"}'
const now = 1_800_000_000_000
const timestamp = String(now / 1000)
const sign = (id: string, time: string, payload: string, with_ = key) =>
  `v1,${createHmac('sha256', with_).update(`${id}.${time}.${payload}`).digest('base64')}`
const good = { id: 'msg_1', timestamp, signature: sign('msg_1', timestamp, body) }

describe('verifySvixSignature', () => {
  it('matches the example published by Svix', () => {
    const example = {
      id: 'msg_p5jXN8AQM9LWM0D4loKWxJek', timestamp: '1614265330', signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE='
    }
    expect(verifySvixSignature('{"test": 2432232314}', example, 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 1614265330_000)).toBe(true)
  })

  it('accepts any valid signature in the list', () => {
    const signature = `v1,${randomBytes(32).toString('base64')} v1a,ignored ${good.signature}`
    expect(verifySvixSignature(body, { ...good, signature }, secret, now)).toBe(true)
  })

  it.each([
    ['a changed body', '{"type":"email.bounced"}', good],
    ['a changed id', body, { ...good, id: 'msg_2' }],
    ['another key', body, { ...good, signature: sign('msg_1', timestamp, body, randomBytes(24)) }],
    ['another version', body, { ...good, signature: good.signature.replace('v1', 'v2') }],
    ['a missing signature', body, { ...good, signature: undefined }],
    ['a malformed timestamp', body, { ...good, timestamp: 'NaN' }]
  ])('rejects %s', (_label, payload, headers) => {
    expect(verifySvixSignature(payload, headers, secret, now)).toBe(false)
  })

  it('rejects timestamps more than five minutes away in either direction', () => {
    for (const offset of [-301, 301]) {
      const time = String(now / 1000 + offset)
      expect(verifySvixSignature(body, { id: 'msg_1', timestamp: time, signature: sign('msg_1', time, body) }, secret, now)).toBe(false)
    }
  })

  it('rejects everything when the secret decodes to nothing', () => {
    expect(verifySvixSignature(body, { ...good, signature: sign('msg_1', timestamp, body, Buffer.alloc(0)) }, 'whsec_', now)).toBe(false)
  })
})
