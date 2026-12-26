import { expect, it } from 'vitest'
import { googleErrorMessage } from '../../app/utils/auth-form'

it('explains a failed Google sign-in without repeating what the address bar says', () => {
  expect(googleErrorMessage(undefined)).toBe('')
  expect(googleErrorMessage('access_denied')).toContain('cancelled')
  expect(googleErrorMessage('Call 0800-SCAM')).toBe('We could not sign you in with Google. Please try again.')
  expect(googleErrorMessage(['a', 'b'])).toBe('')
})
