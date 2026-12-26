interface NewBookingPrefill { customer?: { id: string, name: string }, date?: string }

/** Opens the "New booking" slideover that lives in the dashboard layout. */
export function useNewBooking() {
  const open = useState('new-booking-open', () => false)
  const prefill = useState<NewBookingPrefill>('new-booking-prefill', () => ({}))

  return {
    open,
    prefill,
    openNewBooking: (values: NewBookingPrefill = {}) => {
      prefill.value = values
      open.value = true
    }
  }
}
