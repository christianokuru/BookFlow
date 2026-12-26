import type { H3Event } from 'h3'
import { releaseAppContext } from '../lib/context'

/** Runs deferred work and closes the request's database pool once the response is on its way. */
export default defineNitroPlugin((nitro) => {
  const release = (event: H3Event) => event.waitUntil(releaseAppContext(event))
  nitro.hooks.hook('afterResponse', event => release(event))
  // h3 skips `afterResponse` when a handler throws.
  nitro.hooks.hook('error', (_error, { event, tags }) => {
    if (event && (tags as string[] | undefined)?.includes('request')) release(event as H3Event)
  })
})
