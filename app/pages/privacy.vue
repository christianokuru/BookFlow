<script setup lang="ts">
const SECTIONS = [
  {
    heading: 'Who is responsible for what',
    paragraphs: [
      'Businesses use BookFlow to take bookings. When you book with one of them, that business decides why your details are needed and how they are used. BookFlow stores and processes them on the business\'s behalf.',
      'For business accounts and team logins, BookFlow is responsible for the data itself.'
    ]
  },
  {
    heading: 'When you make a booking',
    paragraphs: ['You do not need an account. We store what you enter and what follows from it:'],
    list: [
      'Your name, phone number, email address and any note you add.',
      'The service, time, price and status of each booking, with a history of changes.',
      'Payments the business records for your booking: the amount, date and method.',
      'Notes the business writes about you as a customer. Ask the business if you want to see them.'
    ]
  },
  {
    heading: 'When you have a business account',
    paragraphs: ['We store your name, email address, a hashed version of your password, your business profile and settings, the images you upload, and everything your team records in BookFlow. Your active sessions are stored with the IP address and browser they came from, so that access can be checked and revoked.', 'If you sign in with Google, we receive your name and email address from Google. We do not get your Google password and cannot see anything else in your Google account.', 'The people who run BookFlow can see your profile, your plan and payments to us, and totals such as how many bookings you take and the sales you record. This is how we help you, and find and stop fraud. Their admin pages do not show your customers\' names or contact details.']
  },
  {
    heading: 'When you ask to be verified',
    paragraphs: ['You send a photo of an identity document, a photo of yourself holding it, your legal name and a link to your business page. The photos are stored encrypted, only the people who run BookFlow can open them, and they are deleted as soon as we have decided. Photos you upload without sending the form are deleted after a day. We keep your legal name, the type of document, the registration number, the link and the result for as long as your business is on BookFlow, so that we can answer reports of fraud. Customers only see the badge.']
  },
  {
    heading: 'Cookies and storage on your device',
    paragraphs: ['There are no advertising or analytics trackers. BookFlow only uses what it needs to work:'],
    list: [
      'A sign-in cookie for business accounts, and one that remembers which business you last opened.',
      'Your light or dark mode choice.',
      'An unfinished booking, kept in the browser tab until you send it or close the tab.'
    ]
  },
  {
    heading: 'Who else handles the data',
    paragraphs: ['We use a small number of providers to run the service. They may process data outside your country.'],
    list: [
      'Cloudflare, which hosts the application and protects it from abuse.',
      'Neon, which hosts the database.',
      'Resend, which delivers emails.',
      'Google, if you choose to sign in with it.',
      'Paystack, which processes payments for business plans and verification. It receives the email address of the person paying and the amount, and handles their card or bank details. BookFlow never sees those.'
    ]
  },
  {
    heading: 'Links that leave BookFlow',
    paragraphs: ['Booking pages can link to WhatsApp, Google Maps and Google Calendar. Nothing is sent to them until you follow a link, and your private booking link is never included.']
  },
  {
    heading: 'Your booking link',
    paragraphs: ['The link in your confirmation email opens your booking without a password. Anyone who has it can view, move or cancel the booking, so keep it private.']
  },
  {
    heading: 'How long data is kept, and your rights',
    paragraphs: [
      'Booking and customer records are kept while the business uses BookFlow, because they are part of its records.',
      'You can ask for a copy of your data, or ask for it to be corrected or deleted. For a booking, contact the business first: its details are on its booking page. In Nigeria these rights come from the Nigeria Data Protection Act 2023, and you may complain to the Nigeria Data Protection Commission.'
    ]
  }
]
</script>

<template>
  <MarketingLegalPage
    title="Privacy"
    summary="What BookFlow stores when you book an appointment or run a business with it, why, and who can see it."
    updated="27 December 2026"
    :sections="SECTIONS"
  />
</template>
