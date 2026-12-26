/** A booking-link suggestion from a business name: "Ada's Beauty Bar" -> "adas-beauty-bar". */
export const slugify = (name: string) => name
  .normalize('NFKD')
  .replace(/[\u0300-\u036F'’]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, '-')
  .slice(0, 60)
  .replace(/^-+|-+$/g, '')
