import { createAuthClient } from 'better-auth/vue'

/** Better Auth browser client. Same-origin, so no base URL is needed. */
export const authClient = createAuthClient()
