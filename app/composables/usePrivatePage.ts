/**
 * For pages whose address is itself a key (booking and invitation links). Keeps the address
 * out of search engines, shared caches, and the Referer header sent to other sites.
 */
export function usePrivatePage() {
  useHead({ meta: [{ name: 'referrer', content: 'no-referrer' }] })
  useSeoMeta({ robots: 'noindex, nofollow, noarchive' })
  if (import.meta.server) {
    useResponseHeader('Referrer-Policy').value = 'no-referrer'
    useResponseHeader('X-Robots-Tag').value = 'noindex, nofollow, noarchive'
    useResponseHeader('Cache-Control').value = 'private, no-store'
  }
}
