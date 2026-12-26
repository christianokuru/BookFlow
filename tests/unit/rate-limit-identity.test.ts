import { describe, expect, it } from 'vitest'
import { describeError } from '../../server/lib/errors'
import { rateLimitIdentity } from '../../server/lib/rate-limit'

describe('rateLimitIdentity', () => {
  it.each([
    ['203.0.113.7', '203.0.113.7'],
    ['::ffff:203.0.113.7', '::ffff:203.0.113.7'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:0DB8:0000:0000:aaaa:bbbb:cccc:dddd', '2001:db8:0:0::/64'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['::1', '0:0:0:0::/64'],
    ['unknown', 'unknown']
  ])('%s -> %s', (ip, expected) => expect(rateLimitIdentity(ip)).toBe(expected))
})

describe('describeError', () => {
  it('never prints query parameters', () => {
    const cause = Object.assign(new Error('duplicate key value'), { code: '23505', constraint: 'customers_uq' })
    const wrapped = Object.assign(new Error('Failed query: insert … params: ada@example.com'), { query: 'insert …', cause })
    expect(describeError(wrapped)).toBe('postgres 23505 (customers_uq): duplicate key value')
    expect(describeError(Object.assign(new Error('params: ada@example.com'), { query: 'x', cause: new Error('timeout') }))).toBe('query failed: timeout')
  })
})
