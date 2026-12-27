/**
 * Whether customers can be asked for money before the appointment: deposits and online booking
 * payments. Off, because the money went straight to the business, so a fake one could collect it and
 * disappear. Do not turn it on before payments are held until the service is done (docs/PAYMENTS.md).
 * Businesses paying for their own plan is not affected.
 */
export const BOOKING_PAYMENTS: boolean = false
