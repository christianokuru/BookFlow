import { describe, expect, it } from 'vitest'
import type { PublicBusinessDto } from '../../shared/types/api'
import { mergeStoredDraft, resolveAttempt, type BookingDraft } from '../../app/composables/useBookingDraft'
import { brandThemeCss, contrastRatio, readableAccent } from '../../app/utils/brand-color'
import { businessJsonLd, businessMetaDescription } from '../../app/utils/business-seo'
import { buildIcs, googleCalendarUrl } from '../../app/utils/calendar-links'
import { directionsUrl, phoneUrl, whatsappChatUrl } from '../../app/utils/contact-links'

describe('brand colour', () => {
  it.each(['#000000', '#ffffff', '#ffff00', '#a855f7', '#0b0d17', '#1e40af', '#808080'])('keeps %s readable in both themes', (brand) => {
    for (const surface of ['#1a1f30', '#f5f6fa']) {
      expect(contrastRatio(readableAccent(brand, surface), surface)).toBeGreaterThanOrEqual(4.5)
    }
    // Button text: near-black ink in dark mode, white in light mode.
    expect(contrastRatio(readableAccent(brand, '#1a1f30'), '#141828')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(readableAccent(brand, '#f5f6fa'), '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })

  it('leaves a colour alone when it already passes', () => {
    expect(readableAccent('#1e3a8a', '#f5f6fa')).toBe('#1e3a8a')
  })

  it('never lets anything but a hex colour into the stylesheet', () => {
    expect(brandThemeCss('red;}</style><script>')).toBe('')
    expect(brandThemeCss('#22d3ee')).toContain('--ui-primary:#')
  })
})

describe('contact links', () => {
  it.each([
    ['0803 123 4567', 'https://wa.me/2348031234567'],
    ['+234 803 123 4567', 'https://wa.me/2348031234567'],
    ['2348031234567', 'https://wa.me/2348031234567'],
    ['8031234567', 'https://wa.me/2348031234567'],
    ['00447700900123', 'https://wa.me/447700900123']
  ])('turns %s into a WhatsApp link', (phone, url) => {
    expect(whatsappChatUrl(phone, 'Africa/Lagos')).toBe(url)
  })

  it('offers no WhatsApp link for landlines, missing numbers or unknown countries', () => {
    expect(whatsappChatUrl('01 234 5678', 'Africa/Lagos')).toBeNull()
    expect(whatsappChatUrl(null, 'Africa/Lagos')).toBeNull()
    expect(whatsappChatUrl('0803 123 4567', 'America/New_York')).toBeNull()
  })

  it('uses the local dialling code elsewhere and encodes the message', () => {
    expect(whatsappChatUrl('024 123 4567', 'Africa/Accra', 'Hi & hello')).toBe('https://wa.me/233241234567?text=Hi%20%26%20hello')
    expect(phoneUrl('0803 123 4567', 'Africa/Lagos')).toBe('tel:+2348031234567')
    expect(phoneUrl('(212) 555-0100', 'America/New_York')).toBe('tel:2125550100')
  })

  it('needs a street address for directions', () => {
    expect(directionsUrl({ name: 'Ada', address: null, city: 'Lagos' })).toBeNull()
    expect(directionsUrl({ name: 'Ada', address: '1 Allen Ave', city: 'Ikeja' })).toContain('destination=Ada%2C%201%20Allen%20Ave%2C%20Ikeja')
  })
})

describe('calendar links', () => {
  const event = {
    uid: 'BF-1@bookflow', title: 'Trim, wash; style', description: 'Line one\nLine two', location: 'Ikeja',
    startsAt: '2026-01-05T09:00:00.000Z', endsAt: '2026-01-05T10:30:00.000Z'
  }

  it('writes a valid event with escaped text and CRLF line endings', () => {
    const ics = buildIcs(event, new Date('2026-01-01T00:00:00Z'))
    expect(ics).toContain('DTSTART:20260105T090000Z\r\nDTEND:20260105T103000Z\r\n')
    expect(ics).toContain('SUMMARY:Trim\\, wash\\; style\r\n')
    expect(ics).toContain('DESCRIPTION:Line one\\nLine two\r\n')
    expect(ics.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('folds long lines at 75 octets, counting multi-byte characters', () => {
    const ics = buildIcs({ ...event, title: 'Ṣọlá '.repeat(40) })
    for (const line of ics.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    expect(ics.replace(/\r\n /g, '')).toContain('Ṣọlá '.repeat(40))
  })

  it('prefills Google Calendar', () => {
    expect(new URL(googleCalendarUrl(event)).searchParams.get('dates')).toBe('20260105T090000Z/20260105T103000Z')
  })
})

describe('booking draft', () => {
  const draft: BookingDraft = {
    serviceId: 'service-1', staffId: null, startsAt: '2026-01-05T09:00:00.000Z',
    customer: { name: 'Ada', email: 'ada@example.com', phone: '0803' }, note: '', attempt: null
  }

  it('keeps one idempotency key while the booking is the same', () => {
    const first = resolveAttempt(draft, () => 'key-1')
    expect(resolveAttempt({ ...draft, attempt: first, note: 'edited' }, () => 'key-2').key).toBe('key-1')
  })

  it.each([
    { startsAt: '2026-01-05T10:00:00.000Z' }, { serviceId: 'service-2' }, { staffId: 'staff-1' },
    { customer: { name: 'Ada', email: 'other@example.com', phone: '0803' } }
  ])('starts a new attempt after %o', (change) => {
    const first = resolveAttempt(draft, () => 'key-1')
    expect(resolveAttempt({ ...draft, attempt: first, ...change }, () => 'key-2').key).toBe('key-2')
  })

  it('keeps typed details but not the time when another service is opened', () => {
    const merged = mergeStoredDraft(draft, 'service-2')
    expect(merged).toMatchObject({ serviceId: 'service-2', startsAt: null, customer: draft.customer })
    expect(mergeStoredDraft(draft, 'service-1').startsAt).toBe(draft.startsAt)
    expect(mergeStoredDraft(draft, null).startsAt).toBe(draft.startsAt)
  })
})

describe('search metadata', () => {
  const business: PublicBusinessDto = {
    name: 'Ada </script><script>alert(1)</script>', slug: 'ada', category: 'barber', description: 'Fades and trims. '.repeat(20),
    email: 'ada@example.com', phone: null, address: null, city: 'Lagos', timezone: 'Africa/Lagos', currency: 'NGN', logoUrl: '/media/1',
    brandColor: '#a855f7', bookingEnabled: true, cancellationPolicy: null, bookingInstructions: null, minNoticeMinutes: 0, maxAdvanceDays: 60,
    showBranding: true, hours: [{ weekday: 1, opensAt: 540, closesAt: 1440, breaks: [] }],
    services: [{ id: '1', name: 'Cut', description: null, priceMinor: 500_000, depositMinor: 0, durationMinutes: 30, imageUrl: null }], staff: []
  }

  it('cannot be broken out of by business text', () => {
    const json = businessJsonLd(business, 'https://bookflow.test/ada')
    expect(json).not.toContain('<')
    expect(JSON.parse(json)).toMatchObject({
      '@type': 'HairSalon',
      'name': business.name,
      'image': 'https://bookflow.test/media/1',
      'openingHoursSpecification': [{ dayOfWeek: 'Monday', opens: '09:00', closes: '23:59' }],
      'makesOffer': [{ price: 5000, priceCurrency: 'NGN' }]
    })
  })

  it('keeps descriptions short enough for search results', () => {
    expect(businessMetaDescription(business).length).toBeLessThanOrEqual(160)
  })
})
