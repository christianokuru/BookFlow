/** Applies a business's colour as the accent of the current page, including dialogs rendered outside it. */
export function useBrandTheme(brandColor: MaybeRefOrGetter<string | undefined>) {
  useHead({
    style: [{
      key: 'brand-theme',
      innerHTML: () => brandThemeCss(toValue(brandColor) ?? '')
    }]
  })
}
