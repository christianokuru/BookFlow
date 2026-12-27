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
    paragraphs: ['Booking is free, and no payment is taken when you book. You pay the business directly, after the service. A payment appears as received once the business records it.', 'BookFlow does not hold money and cannot return a payment. Do not send money before the appointment to someone you do not know. Payments, refunds, the quality of the service and any dispute about them are between the customer and the business.']
  },
  {
    heading: 'If you run a business on BookFlow',
    paragraphs: ['You are responsible for what happens under your account. In particular, you agree to:'],
    list: [
      'Keep your prices, hours, services and policies accurate, and honour the bookings you confirm.',
      'Not ask customers to pay in order to book.',
      'Use customer details only to run your business, and follow the data protection law that applies to you.',
      'Keep your password private, and give team members only the access they need.',
      'Not upload anything unlawful, misleading or belonging to someone else.'
    ]
  },
  {
    heading: 'The Verified badge',
    paragraphs: ['BookFlow has only checked businesses that show the Verified badge. It means that, on the day of the check, we compared an owner\'s identity document with their photo and saw that they control the business\'s page. It is not a promise about the quality of the service, and it does not make BookFlow responsible for the business.', 'The fee is paid once and covers the check, whatever the result. If something is missing you can send it again without paying. We can refuse a business or take the badge away, for example after reports of fraud, and it disappears when the business changes its name until we have checked it again.']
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
    paragraphs: ['You can stop using BookFlow at any time. Accounts that break these terms or put other people at risk may be suspended. The booking page then goes offline and no new bookings can be made. We tell you the reason, and you can still see your records.']
  }
]
</script>

<template>
  <MarketingLegalPage
    title="Terms of use"
    summary="The agreement for using BookFlow, whether you are booking an appointment or taking bookings for your business."
    updated="27 December 2026"
    :sections="SECTIONS"
  />
</template>
