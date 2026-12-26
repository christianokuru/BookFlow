import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  rules: {
    'vue/multi-word-component-names': 'off',
    'vue/html-self-closing': 'off',
    'no-console': ['error', { allow: ['warn', 'error', 'info'] }]
  }
}).prepend({ ignores: ['.nuxt*/**', '.output*/**', 'public/**', 'server/db/migrations/**'] })
