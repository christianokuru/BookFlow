const DIALOG = '[role="dialog"], [role="alertdialog"]'

/**
 * Returns keyboard focus to where it was when a dialog closes (WCAG 2.4.3).
 * Nuxt UI 3 cancels Reka's own focus return in Modal, Slideover and Drawer.
 */
export default defineNuxtPlugin(() => {
  let lastFocused: HTMLElement | null = null
  document.addEventListener('focusin', ({ target }) => {
    if (target instanceof HTMLElement && !target.closest(`${DIALOG}, [role="menu"], [role="listbox"], [data-reka-focus-guard]`)) lastFocused = target
  })

  // Dialogs are teleported, so closing one removes it from <body>.
  new MutationObserver((mutations) => {
    const closed = mutations.some(({ removedNodes }) => [...removedNodes].some(node =>
      node instanceof HTMLElement && (node.matches(DIALOG) || node.querySelector(DIALOG))))
    if (!closed || document.querySelector(DIALOG)) return
    const { activeElement } = document
    if ((!activeElement || activeElement === document.body) && lastFocused?.isConnected) lastFocused.focus({ preventScroll: true })
  }).observe(document.body, { childList: true })
})
