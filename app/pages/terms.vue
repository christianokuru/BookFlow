<script setup lang="ts">
const SECTIONS = [
  {
    heading: 'What BookFlow does',
    paragraphs: ['BookFlow gives businesses a public booking page and tools to manage appointments, customers and payment records. The appointment itself is an agreement between the customer and the business. BookFlow does not provide the service that was booked.']
  },
  {
    heading: 'If you book an appointment',
    paragraphs: ['Give accurate contact details and only book times you intend to keep. A booking marked as pending is a request: it is agreed only once the business confirms it. The business\'s own cancellation policy applies, and online changes close at the time shown on your booking.']
  },
  {
    heading: 'Payments and refunds',
    paragraphs: ['Some businesses take online payments. These are processed by Paystack and settled to the business\'s bank account, minus Paystack\'s fee and the BookFlow fee shown on the business\'s plan. All other payments are made directly to the business, and appear as received once it records them. Refunds are the responsibility of the business, however you paid.']
  },
  {
    heading: 'If you run a business on BookFlow',
    paragraphs: ['You are responsible for what happens under your account. In particular, you agree to:'],
    list: [
      'Keep your prices, hours, services and policies accurate, and honour the bookings you confirm.',
      'Use customer details only to run your business, and follow the data protection law that applies to you.',
      'Keep your password private, and give team members only the access they need.',
      'Not upload anything unlawful, misleading or belonging to someone else.'
    ]
  },
  {
    heading: 'Plans',
    paragraphs: ['The free plan has limits, shown on the pricing page. Paid plans run for the period you have paid for and are switched on once payment is confirmed. When a paid period ends without renewal, the account returns to the free limits and its records are kept.']
  },
  {
    heading: 'Availability and changes',
    paragraphs: ['We work to keep BookFlow running, but it may be interrupted for maintenance or by faults outside our control. Features and prices can change. We will give business account holders reasonable notice of changes that affect them.']
  },
  {
    heading: 'Ending an account',
    paragraphs: ['You can stop using BookFlow at any time. Accounts that break these terms or put other people at risk may be suspended.']
  }
]
</script>

<template>
  <MarketingLegalPage
    title="Terms of use"
    summary="The agreement for using BookFlow, whether you are booking an appointment or taking bookings for your business."
    updated="26 December 2026"
    :sections="SECTIONS"
  />
</template>
