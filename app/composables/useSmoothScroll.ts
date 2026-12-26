/**
 * Smooth scrolling for pages that are read from top to bottom: links to a section glide there and,
 * with a mouse or trackpad, the wheel is eased by Lenis. Touch screens already scroll smoothly, so
 * Lenis does not load there. People who ask for less motion get neither.
 *
 * Not for pages with dialogs: Lenis moves the window itself, so it would also scroll what lies behind one.
 */
export function useSmoothScroll() {
  const router = useRouter()
  let stop: (() => void) | undefined
  let isGone = false

  onMounted(async () => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // An option of Nuxt's own scroll behaviour, missing from the router's types. Nuxt reads it each time
    // a link leads to a section. Setting it in nuxt.config would ignore the preference checked above.
    Object.assign(router.options, { scrollBehaviorType: 'smooth' })
    if (!window.matchMedia('(pointer: fine)').matches) return
    const { default: Lenis } = await import('lenis')
    if (isGone) return
    const lenis = new Lenis({ autoRaf: true, allowNestedScroll: true })
    // Otherwise a wheel movement that is still easing out would override the router's scroll position.
    const removeGuard = router.beforeEach(() => {
      lenis.stop()
      lenis.start()
    })
    stop = () => {
      removeGuard()
      lenis.destroy()
    }
  })
  onBeforeUnmount(() => {
    isGone = true
    stop?.()
  })
}
