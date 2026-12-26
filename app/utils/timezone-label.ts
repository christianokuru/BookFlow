/** "Africa/Lagos" -> "Lagos time" */
export const timezoneLabel = (timeZone: string) =>
  timeZone === 'UTC' ? 'UTC' : `${timeZone.split('/').pop()!.replace(/_/g, ' ')} time`
