const CALLING_CODES: Record<string, string> = { NGN: '234', GHS: '233', KES: '254', ZAR: '27', GBP: '44', USD: '1' }

export const telUrl = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`

/**
 * WhatsApp needs an international number. Local numbers (0803 123 4567) take the calling code
 * of the business's currency; null when the country cannot be told.
 */
export function whatsappUrl(phone: string, currency: string, text?: string): string | null {
  const digits = phone.replace(/\D/g, '')
  const code = CALLING_CODES[currency]
  const query = text ? `?text=${encodeURIComponent(text)}` : ''
  if (phone.trim().startsWith('+')) return `https://wa.me/${digits}${query}`
  if (digits.startsWith('00')) return `https://wa.me/${digits.slice(2)}${query}`
  if (!code) return null
  if (digits.startsWith('0')) return `https://wa.me/${code}${digits.slice(1)}${query}`
  return digits.startsWith(code) ? `https://wa.me/${digits}${query}` : null
}
