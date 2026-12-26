/** All money is stored and transported as integer minor units (kobo, cents). */
export function formatMoney(minor: number, currency = 'NGN'): string {
  const whole = minor % 100 === 0
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en', {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2
  }).format(minor / 100)
}

export const toMinor = (major: number) => Math.round(major * 100)
export const toMajor = (minor: number) => minor / 100
