import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  rules: {
    'vue/multi-word-component-names': 'off',
    'vue/html-self-closing': 'off',
    'no-console': ['error', { allow: ['warn', 'error', 'info'] }]
  }
}).append({
  // The Nuxt preset ignores every folder named "public", which would skip our public API.
  ignores: ['.nuxt*/**', '.output*/**', 'server/db/migrations/**', '!**/public', '!server/api/public/**', '!app/components/public/**', 'public/**']
})
