export interface BookingDraft {
  serviceId: string | null
  /** Null means "anyone available". */
  staffId: string | null
  startsAt: string | null
  customer: { name: string, email: string, phone: string }
  note: string
  attempt: { key: string, fingerprint: string } | null
}

const emptyDraft = (): BookingDraft => ({
  serviceId: null,
  staffId: null,
  startsAt: null,
  customer: { name: '', email: '', phone: '' },
  note: '',
  attempt: null
})

/**
 * Pairs a booking attempt with an idempotency key. Retrying the same booking reuses the
 * key, so a response lost on a bad connection can never create a second booking.
 */
export function resolveAttempt(draft: BookingDraft, newKey: () => string = () => crypto.randomUUID()) {
  const { serviceId, staffId, startsAt, customer } = draft
  const fingerprint = JSON.stringify([serviceId, staffId, startsAt, customer.name, customer.email, customer.phone])
  return draft.attempt?.fingerprint === fingerprint ? draft.attempt : { key: newKey(), fingerprint }
}

/** Combines what the visitor typed earlier with the service in the link they just opened. */
export function mergeStoredDraft(stored: Partial<BookingDraft>, linkedServiceId: string | null): BookingDraft {
  const draft = { ...emptyDraft(), ...stored }
  if (linkedServiceId && linkedServiceId !== draft.serviceId) {
    return { ...draft, serviceId: linkedServiceId, startsAt: null, attempt: null }
  }
  return draft
}

/** An in-progress booking, kept for this browser tab only so a refresh loses nothing. */
export function useBookingDraft(slug: string, linkedServiceId: string | null) {
  const storageKey = `bookflow:draft:${slug}`
  const draft = ref(mergeStoredDraft({}, linkedServiceId))
  /** False during server rendering and hydration, when stored progress is not known yet. */
  const restored = ref(false)

  onMounted(() => {
    draft.value = mergeStoredDraft(readStored(storageKey), linkedServiceId)
    restored.value = true
  })
  watch(draft, (value) => {
    if (!restored.value) return
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(value))
    } catch {
      // Storage can be full or blocked; the flow still works without persistence.
    }
  }, { deep: true })

  function idempotencyKey(): string {
    draft.value.attempt = resolveAttempt(draft.value)
    return draft.value.attempt.key
  }

  function clearDraft() {
    restored.value = false
    try {
      sessionStorage.removeItem(storageKey)
    } catch {
      // Nothing was stored if storage is blocked.
    }
  }

  return { draft, restored, idempotencyKey, clearDraft }
}

function readStored(key: string): Partial<BookingDraft> {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? '{}')
  } catch {
    return {}
  }
}
