import { fileURLToPath } from 'node:url'
import pwaOptions from './app/theme/pwa'

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  future: { compatibilityVersion: 4 },
  buildDir: process.env.NUXT_BUILD_DIR || '.nuxt',
  modules: ['@nuxt/ui', '@nuxt/eslint', '@vite-pwa/nuxt'],
  css: ['~/assets/css/main.css'],
  devtools: { enabled: false },
  typescript: { strict: true },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      titleTemplate: '%s · BookFlow',
      title: 'Bookings that run themselves',
      viewport: 'width=device-width, initial-scale=1, viewport-fit=cover',
      meta: [
        { name: 'description', content: 'Online booking, deposits and customer management for appointment-based businesses.' },
        { name: 'theme-color', content: '#0b0d17' },
        { name: 'apple-mobile-web-app-capable', content: 'yes' },
        { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
        { rel: 'apple-touch-icon', href: '/icon-192.png' }
      ]
    }
  },

  // Reference design is a dark glass UI: dark is the default, light is supported.
  colorMode: { preference: 'dark', fallback: 'dark' },
  ui: {
    theme: { colors: ['primary', 'secondary', 'success', 'info', 'warning', 'error', 'neutral'] }
  },
  // Self-host fonts at build time; no third-party requests at runtime.
  fonts: { families: [{ name: 'Inter', provider: 'google', weights: [400, 500, 600, 700] }] },
  // Icons ship with the Worker. The defaults on Cloudflare fetch them from a CDN and turn
  // /api/_nuxt_icon into an open proxy to iconify.design.
  icon: { fallbackToApi: false, serverBundle: 'local', clientBundle: { scan: true, sizeLimitKb: 256 } },

  runtimeConfig: {
    public: { appName: 'BookFlow' }
  },

  nitro: {
    preset: 'cloudflare_module',
    cloudflare: { deployConfig: false, nodeCompat: true },
    alias: { 'pg-native': fileURLToPath(new URL('./server/shims/pg-native.ts', import.meta.url)) },
    // @ts-expect-error Nuxt's config type omits Nitro's `tasks` flag.
    experimental: { tasks: true },
    scheduledTasks: { '*/5 * * * *': ['notifications:dispatch'] },
    esbuild: { options: { target: 'es2022' } }
  },

  routeRules: {
    '/dashboard/**': { ssr: false },
    '/onboarding': { ssr: false }
  },

  pwa: pwaOptions()
})
