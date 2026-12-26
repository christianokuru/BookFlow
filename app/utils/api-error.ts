import type { ApiErrorData } from '#shared/types/api'

/** Normalises anything thrown by `$fetch`/`useFetch` into the API's error shape. */
export function toApiError(error: unknown): ApiErrorData {
  const body = (error as { data?: { data?: ApiErrorData } } | null)?.data?.data
  if (body?.message) return body
  return { code: 'NETWORK', message: 'We could not reach BookFlow. Check your connection and try again.' }
}

/** Server-side field errors in the shape `UForm.setErrors()` expects. */
export const toFormErrors = (error: unknown) =>
  Object.entries(toApiError(error).fields ?? {}).map(([name, message]) => ({ name, message }))
