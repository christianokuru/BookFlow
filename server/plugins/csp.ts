import { createHash, randomBytes } from 'node:crypto'
import { setResponseHeader } from 'h3'

/** Nuxt UI adds this in the browser on client-rendered pages, where no nonce can reach it. Allowed by content. */
const NUXT_UI_CLEANUP = 'document.head.removeChild(document.querySelector(\'[data-nuxt-ui-colors]\'))'
const cleanupHash = createHash('sha256').update(NUXT_UI_CLEANUP).digest('base64')

/** Per-response nonce: only scripts rendered by the app run, so injected markup stays inert. */
export default defineNitroPlugin((nitro) => {
  // Vite's dev client relies on inline scripts, eval and a websocket.
  if (import.meta.dev) return

  nitro.hooks.hook('render:html', (html, { event }) => {
    const nonce = randomBytes(16).toString('base64')
    const addNonce = (chunk: string) => chunk.replaceAll(/<script(?=[\s>])/g, `<script nonce="${nonce}"`)
    html.head = html.head.map(addNonce)
    html.bodyPrepend = html.bodyPrepend.map(addNonce)
    html.bodyAppend = html.bodyAppend.map(addNonce)

    setResponseHeader(event, 'Content-Security-Policy', [
      'default-src \'self\'',
      `script-src 'self' 'nonce-${nonce}' 'sha256-${cleanupHash}'`,
      // Nuxt UI writes theme colours and component positions as inline styles.
      'style-src \'self\' \'unsafe-inline\'',
      'img-src \'self\' data: blob:',
      'font-src \'self\'',
      'connect-src \'self\'',
      'worker-src \'self\'',
      'manifest-src \'self\'',
      'object-src \'none\'',
      'base-uri \'self\'',
      'form-action \'self\'',
      'frame-ancestors \'none\''
    ].join('; '))
  })
})
