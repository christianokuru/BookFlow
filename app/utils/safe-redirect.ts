const BASE = 'http://internal.invalid'

/**
 * Accepts only same-origin paths from `?redirect=`. The value is resolved the way a browser
 * would, because browsers drop tabs/newlines and read "\" as "/", which defeats prefix checks.
 */
export function safeRedirect(value: unknown, fallback = '/dashboard'): string {
  if (typeof value !== 'string' || !value.startsWith('/')) return fallback
  try {
    const url = new URL(value, BASE)
    const path = `${url.pathname}${url.search}${url.hash}`
    // "/.//host" normalises to "//host", which would leave the site if used again.
    return url.origin === BASE && !path.startsWith('//') ? path : fallback
  } catch {
    return fallback
  }
}
