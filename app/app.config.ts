export default defineAppConfig({
  ui: {
    colors: {
      primary: 'purple',
      secondary: 'cyan',
      success: 'emerald',
      info: 'blue',
      warning: 'amber',
      error: 'rose',
      neutral: 'ink'
    },
    button: { slots: { base: 'font-medium cursor-pointer' }, defaultVariants: { size: 'lg' } },
    input: { slots: { root: 'w-full' }, defaultVariants: { size: 'lg' } },
    textarea: { slots: { root: 'w-full' }, defaultVariants: { size: 'lg' } },
    select: { slots: { base: 'w-full' }, defaultVariants: { size: 'lg' } },
    selectMenu: { slots: { base: 'w-full' }, defaultVariants: { size: 'lg' } },
    inputNumber: { slots: { root: 'w-full' }, defaultVariants: { size: 'lg' } },
    card: { slots: { root: 'glass ring-0 divide-default' } }
  }
})
