import { describe, expect, it } from 'vitest'
import {
  allowedTransitions, assertCustomerMay, assertReschedulable, assertTransition, customerMay, initialStatus
} from '../../server/modules/bookings/policy'
import { containsPattern } from '../../server/modules/bookings/queries'
import { BOOKING_STATUSES } from '../../shared/utils/constants'

const now = new Date('2030-01-07T09:00:00Z')
const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3_600_000)
const code = (code: string) => expect.objectContaining({ code })

describe('initialStatus', () => {
  it('confirms public bookings only when auto-confirm is on and no deposit is due', () => {
    expect(initialStatus('public', true, 0)).toBe('confirmed')
    expect(initialStatus('public', true, 100)).toBe('pending')
    expect(initialStatus('public', false, 0)).toBe('pending')
  })

  it('always confirms dashboard bookings', () => {
    expect(initialStatus('dashboard', false, 100)).toBe('confirmed')
  })
})

describe('transitions', () => {
  it('hides outcomes until the appointment has started', () => {
    expect(allowedTransitions({ status: 'confirmed', startsAt: hoursFromNow(1) }, now)).toEqual(['cancelled'])
    expect(allowedTransitions({ status: 'confirmed', startsAt: now }, now)).toEqual(['completed', 'cancelled', 'no_show'])
    expect(allowedTransitions({ status: 'cancelled', startsAt: hoursFromNow(-1) }, now)).toEqual([])
  })

  it('accepts exactly the transitions it lists', () => {
    for (const hours of [-1, 1]) {
      for (const status of BOOKING_STATUSES) {
        const booking = { status, startsAt: hoursFromNow(hours) }
        for (const to of BOOKING_STATUSES) {
          const attempt = () => assertTransition(booking, to, now)
          if (allowedTransitions(booking, now).includes(to)) expect(attempt).not.toThrow()
          else expect(attempt).toThrow(code('INVALID_TRANSITION'))
        }
      }
    }
  })

  it('only reschedules open bookings', () => {
    expect(() => assertReschedulable('pending')).not.toThrow()
    expect(() => assertReschedulable('confirmed')).not.toThrow()
    for (const status of ['cancelled', 'completed', 'no_show'] as const) {
      expect(() => assertReschedulable(status)).toThrow(code('INVALID_TRANSITION'))
    }
  })
})

describe('customer changes', () => {
  const policy = { allowCustomerCancel: true, allowCustomerReschedule: true, changeWindowHours: 24 }

  it.each(['pending', 'confirmed'] as const)('enforces the change window on %s bookings', (status) => {
    const early = { status, startsAt: hoursFromNow(24) }
    const late = { status, startsAt: hoursFromNow(23.99) }
    for (const change of ['cancel', 'reschedule'] as const) {
      expect(() => assertCustomerMay(change, early, policy, now)).not.toThrow()
      expect(customerMay(change, early, policy, now)).toBe(true)
      expect(() => assertCustomerMay(change, late, policy, now)).toThrow(code('CHANGE_WINDOW_PASSED'))
      expect(customerMay(change, late, policy, now)).toBe(false)
    }
  })

  it('does not allow changes after the start even without a window', () => {
    expect(customerMay('cancel', { status: 'confirmed', startsAt: hoursFromNow(-0.1) }, { ...policy, changeWindowHours: 0 }, now)).toBe(false)
  })

  it('honours the switches independently', () => {
    const booking = { status: 'confirmed' as const, startsAt: hoursFromNow(48) }
    const noCancel = { ...policy, allowCustomerCancel: false }
    expect(() => assertCustomerMay('cancel', booking, noCancel, now)).toThrow(code('FORBIDDEN'))
    expect(customerMay('reschedule', booking, noCancel, now)).toBe(true)
    expect(customerMay('reschedule', booking, { ...policy, allowCustomerReschedule: false }, now)).toBe(false)
  })

  it('reports a closed booking before anything else', () => {
    const booking = { status: 'cancelled' as const, startsAt: hoursFromNow(1) }
    expect(() => assertCustomerMay('cancel', booking, policy, now)).toThrow(code('INVALID_TRANSITION'))
    expect(customerMay('cancel', booking, policy, now)).toBe(false)
  })
})

describe('containsPattern', () => {
  it('escapes LIKE wildcards', () => {
    expect(containsPattern('50%_a\\b')).toBe('%50\\%\\_a\\\\b%')
  })
})
