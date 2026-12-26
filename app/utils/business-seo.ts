import type { PublicBusinessDto } from '#shared/types/api'
import { BUSINESS_CATEGORY_LABELS, WEEKDAYS, type BusinessCategory } from '#shared/utils/constants'
import { toMajor } from '#shared/utils/money'
import { minutesToTime } from '#shared/utils/time'

const SCHEMA_TYPES: Partial<Record<BusinessCategory, string>> = {
  makeup_artist: 'BeautySalon',
  beauty: 'BeautySalon',
  barber: 'HairSalon',
  hairstylist: 'HairSalon'
}

export function businessMetaDescription(business: PublicBusinessDto): string {
  const place = business.city ? ` in ${business.city}` : ''
  const intro = `Book ${business.name} online. ${BUSINESS_CATEGORY_LABELS[business.category]}${place}.`
  const text = `${intro} ${business.description ?? 'See services, prices and available times.'}`.replace(/\s+/g, ' ')
  return text.length <= 160 ? text : `${text.slice(0, 157).trimEnd()}...`
}

/** LocalBusiness structured data, safe to place inside a script element. */
export function businessJsonLd(business: PublicBusinessDto, url: string): string {
  const { origin } = new URL(url)
  const data = {
    '@context': 'https://schema.org',
    '@type': SCHEMA_TYPES[business.category] ?? 'LocalBusiness',
    'name': business.name,
    url,
    'description': business.description ?? undefined,
    'email': business.email,
    'telephone': business.phone ?? undefined,
    'image': business.logoUrl ? new URL(business.logoUrl, origin).href : undefined,
    'address': business.address || business.city
      ? { '@type': 'PostalAddress', 'streetAddress': business.address ?? undefined, 'addressLocality': business.city ?? undefined }
      : undefined,
    'openingHoursSpecification': business.hours.map(day => ({
      '@type': 'OpeningHoursSpecification',
      'dayOfWeek': WEEKDAYS.find(w => w.value === day.weekday)!.label,
      'opens': minutesToTime(day.opensAt),
      // Schema.org has no 24:00.
      'closes': day.closesAt === 1440 ? '23:59' : minutesToTime(day.closesAt)
    })),
    'makesOffer': business.services.map(service => ({
      '@type': 'Offer',
      'price': toMajor(service.priceMinor),
      'priceCurrency': business.currency,
      'itemOffered': { '@type': 'Service', 'name': service.name, 'description': service.description ?? undefined }
    }))
  }
  // Business text is user input: without this, "</script>" in a description would end the element.
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
