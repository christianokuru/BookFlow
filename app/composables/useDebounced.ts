/** A copy of `source` that settles after `delay` ms without changes. */
export function useDebounced<T>(source: MaybeRefOrGetter<T>, delay = 300): Ref<T> {
  const settled = ref(toValue(source)) as Ref<T>
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(() => toValue(source), (value) => {
    clearTimeout(timer)
    timer = setTimeout(() => { settled.value = value }, delay)
  })
  onScopeDispose(() => clearTimeout(timer))
  return settled
}
