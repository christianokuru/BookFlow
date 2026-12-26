import { definePwaConfig } from '@vite-pwa/nuxt'

/**
 * Only the static shell is cached. API responses and HTML are never stored by
 * the service worker: they are tenant-specific and availability must be fresh.
 */
export default function pwaOptions() {
  return definePwaConfig({
    registerType: 'autoUpdate',
    manifest: {
      name: 'BookFlow',
      short_name: 'BookFlow',
      description: 'Bookings, customers and payments for appointment-based businesses.',
      start_url: '/dashboard',
      scope: '/',
      display: 'standalone',
      background_color: '#0b0d17',
      theme_color: '#0b0d17',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
      ]
    },
    generateSW: {
      globPatterns: ['**/*.{js,css,woff2,svg,png}'],
      navigateFallback: undefined,
      runtimeCaching: []
    },
    client: { installPrompt: true },
    devOptions: { enabled: false }
  })
}
