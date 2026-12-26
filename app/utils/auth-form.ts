import { z } from 'zod'
import { email } from '#shared/schemas/common'

/** Limits match the Better Auth configuration in server/lib/auth.ts. */
export const newPassword = z.string().min(10, 'Use at least 10 characters.').max(128, 'Use at most 128 characters.')

export const loginForm = z.object({ email, password: z.string().min(1, 'Enter your password.') })
export const registerForm = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(100),
  email,
  password: newPassword
})
export const emailForm = z.object({ email })
export const resetForm = z.object({ password: newPassword, confirm: z.string() })
  .refine(v => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match.' })

interface AuthError { code?: string, status?: number, message?: string }

/** A message for the user that never says whether an account exists. */
export function authErrorMessage(error: AuthError): string {
  if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.'
  if (error.code === 'INVALID_EMAIL_OR_PASSWORD') return 'Email or password is incorrect.'
  if (error.code === 'PASSWORD_TOO_SHORT' || error.code === 'PASSWORD_TOO_LONG') return 'Use a password of 10 to 128 characters.'
  if (error.code === 'INVALID_TOKEN') return 'This link has expired or was already used.'
  if (!error.status) return 'We could not reach BookFlow. Check your connection and try again.'
  return 'Something went wrong. Please try again.'
}

/** Explains `?error=` after a return from Google. The value comes from the address bar, so it is never shown itself. */
export function googleErrorMessage(code: unknown): string {
  if (typeof code !== 'string' || !code) return ''
  if (code === 'access_denied') return 'You cancelled the Google sign-in. Try again or use your email.'
  if (code === 'email_not_verified') return 'Google has not confirmed this email address. Sign up with your email and a password instead.'
  return 'We could not sign you in with Google. Please try again.'
}

/** Where the verification email sends people: our page handles errors, then forwards them. */
export const verificationCallback = (redirect: string) => `/verify-email?verified=1&redirect=${encodeURIComponent(redirect)}`
