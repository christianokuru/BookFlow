import { createAuthClient } from 'better-auth/vue'

/** Better Auth browser client. Same-origin, so no base URL is needed. */
export const authClient = createAuthClient({
  // The default plugin does a full page load whenever a response names a redirect, racing the
  // router's own navigation after sign-in and dropping whatever the user clicks in between.
  disableDefaultFetchPlugins: true
})
