/** Dialling codes for numbers written in local format, by business timezone. */
const DIAL_CODES: Record<string, string> = {
  'Africa/Lagos': '234',
  'Africa/Accra': '233',
  'Africa/Nairobi': '254',
  'Africa/Johannesburg': '27',
  'Europe/London': '44'
}

/** Digits of the full international number, or null when the country cannot be known. */
export function toInternationalDigits(phone: string, timezone: string): string | null {
  const digits = phone.replace(/\D/g, '')
  if (phone.trim().startsWith('+')) return digits
  if (digits.startsWith('00')) return digits.slice(2)

  const code = DIAL_CODES[timezone]
  if (!code) return null
  if (digits.startsWith('0')) return code + digits.slice(1)
  if (digits.startsWith(code) && digits.length > 10) return digits
  return digits.length <= 10 ? code + digits : null
}

/** WhatsApp chat link, or null when the number is not one WhatsApp could reach. */
export function whatsappChatUrl(phone: string | null, timezone: string, text?: string): string | null {
  const digits = phone && toInternationalDigits(phone, timezone)
  if (!digits) return null
  // Nigerian mobiles are 234 followed by 7, 8 or 9 and nine more digits; landlines are not on WhatsApp.
  if (digits.startsWith('234') && !/^234[789]\d{9}$/.test(digits)) return null
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`
}

export function phoneUrl(phone: string, timezone: string): string {
  const digits = toInternationalDigits(phone, timezone)
  return `tel:${digits ? `+${digits}` : phone.replace(/[^\d+]/g, '')}`
}

export const joinAddress = (place: { address: string | null, city: string | null }) =>
  [place.address, place.city].filter(Boolean).join(', ')

/** Only offered with a street address: a city alone would send people to the wrong place. */
export function directionsUrl(place: { name: string, address: string | null, city: string | null }): string | null {
  if (!place.address) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${place.name}, ${joinAddress(place)}`)}`
}
