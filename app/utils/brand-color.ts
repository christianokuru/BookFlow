/** Contrast we hold brand colours to. Slightly above WCAG AA (4.5) so tinted backgrounds still pass. */
const TARGET_CONTRAST = 5

type Rgb = [number, number, number]

const parseHex = (hex: string): Rgb => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb
const toHex = (rgb: Rgb) => `#${rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')}`
const mix = (from: Rgb, to: Rgb, amount: number) => from.map((c, i) => c + (to[i]! - c) * amount) as Rgb

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(parseHex(a)), luminance(parseHex(b))].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/**
 * Nudges a colour towards white or black until it is readable on `surface`.
 * In this theme the text on a solid accent button is close to the page surface,
 * so one adjustment makes both "accent on page" and "text on accent" legible.
 */
export function readableAccent(brand: string, surface: string): string {
  const target: Rgb = luminance(parseHex(surface)) > 0.5 ? [0, 0, 0] : [255, 255, 255]
  for (let amount = 0; amount < 1; amount += 0.04) {
    const candidate = toHex(mix(parseHex(brand), target, amount))
    if (contrastRatio(candidate, surface) >= TARGET_CONTRAST) return candidate
  }
  return toHex(target)
}

/** Lightest dark-theme surface and darkest light-theme surface that accent text sits on. */
const DARK_SURFACE = '#1a1f30'
const LIGHT_SURFACE = '#f5f6fa'

/** CSS that swaps the accent colour of the whole page for a business's brand colour. */
export function brandThemeCss(brand: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(brand)) return ''
  return `:root,.light{--ui-primary:${readableAccent(brand, LIGHT_SURFACE)}}`
    + `.dark{--ui-primary:${readableAccent(brand, DARK_SURFACE)}}`
}
