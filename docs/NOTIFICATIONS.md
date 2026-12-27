# Email and notifications

Emails are sent with the [Resend REST API](https://resend.com/docs/api-reference/emails/send-email) over plain `fetch` (`server/modules/notifications`). There is no SDK and no queue service.

## Two paths

| | Booking emails | Account emails |
|---|---|---|
| Templates | `booking_*`, `owner_*` | `verify_email`, `reset_password`, `member_invitation` |
| Entry point | `queueBookingEmails(tx, …)`, then `ctx.defer(() => dispatchEmails(ctx))` | `sendAuthEmail`, `sendInvitationEmail` |
| Delivery | Transactional outbox (`email_notifications`) | Sent inline, up to 3 quick tries |
| Stored | Snapshot of the booking | Recipient and result only: the link is a secret |

Queueing in the booking's own transaction means an email exists if and only if the change was committed.

## Who gets what

| Event | Customer (if they gave an email) | Business, when the customer acted |
|---|---|---|
| Created | `booking_pending` or `booking_confirmed` | `owner_new_booking` |
| Confirmed | `booking_confirmed` | |
| Cancelled | `booking_cancelled` | `owner_booking_cancelled` |
| Rescheduled | `booking_rescheduled` | `owner_booking_rescheduled` |
| Reminder | `booking_reminder` | |
| Paid online | | `owner_payment_received` |
| Payout account changed | | `owner_payout_changed`, to every owner |
| Verification details sent | | `operator_verification`, to every address in `OPERATOR_EMAILS` |
| Verification decided | | `owner_verification`, to every owner |
| Suspended, reinstated or plan changed by the operator | | `owner_account_notice`, to every owner |
| Paid plan ends in 5 days, ends in a day, has ended | | `owner_plan_ending`, to every owner |

The cancellation reason is only shown to the business. The customer's manage link is derived from `BOOKING_LINK_SECRET` when the email is rendered and never stored. Customer emails for a confirmed booking carry a calendar file.

## Dispatch

1. Due rows are claimed five at a time with `FOR UPDATE SKIP LOCKED`, so dispatchers running in parallel never pick the same row. A claim is a one-minute lease: if the Worker dies, the row becomes due again.
2. The booking is checked again. Emails that are no longer true (booking cancelled, moved, already confirmed, plan renewed) are marked `skipped`.
3. The email is sent outside any transaction, with the row's `dedupe_key` as `Idempotency-Key`. Resend remembers keys for 24 hours, so a retry after a lost response is not delivered twice.

| Result | What happens |
|---|---|
| 2xx | `sent`, with the provider message id |
| 429, 5xx, network error, 10 s timeout, 409 "still processing" | Retried after 1, 4, 16 and 64 minutes; `failed` after 5 attempts |
| Other 4xx | `failed` at once |
| `RESEND_API_KEY` missing | `skipped`. In development the recipient, subject and link are printed to the console; in production the reason is recorded and links are never logged |

## Cron

`notifications:dispatch` runs every 5 minutes: look for online payments nobody reported, queue due booking and plan reminders, dispatch, delete identity photos that were never sent, delete expired `request_limits` rows. Each step runs even if another one fails.

Reminders cover confirmed bookings starting within `reminderHoursBefore` (0 turns them off) that were created at least an hour ago. The key `reminder:<bookingId>:<start>` makes them unique per start time, so a moved booking is reminded again.

Run it by hand: `npm run preview`, then `curl "http://localhost:8787/__scheduled?cron=*/5+*+*+*+*"`.

## Delivery status webhook

`POST /api/webhooks/resend` verifies the Svix signature on the raw body (5 minute tolerance) and answers 401 if it does not match, or 503 while `RESEND_WEBHOOK_SECRET` is not set.

| Resend event | Status | Replaces |
|---|---|---|
| `email.delivered` | `delivered` | `sent` |
| `email.bounced` | `bounced` | `sent`, `delivered` |
| `email.suppressed` | `bounced` | `sent` |
| `email.complained` | `complained` | `sent`, `delivered` |
| `email.failed` | `failed` | `sent` |

Everything else is acknowledged and ignored. Emails are matched by provider message id, or by the `notification_id` tag when the event arrives before the id was stored.

## Setup

1. Verify a sending domain in Resend and set `EMAIL_FROM` to an address on it. Booking emails use the name "<Business> via BookFlow" on that address, with the business as reply-to.
2. `wrangler secret put RESEND_API_KEY` (sending access is enough).
3. Create a webhook for `https://<app>/api/webhooks/resend` with the five events above, then `wrangler secret put RESEND_WEBHOOK_SECRET` with its `whsec_…` secret.

`RESEND_BASE_URL` overrides the API address; the tests use it to point at a local server.

## Templates

`templates/layout.ts` turns plain-text content into HTML and text. It escapes every value, so templates must never build HTML. Names that look like links are left out of greetings, because anyone can enter someone else's address in a public form.

## Tests

- `tests/unit/email-templates.test.ts`, `tests/unit/email-webhook-signature.test.ts`
- `tests/integration/notifications.test.ts`: real Postgres and a local HTTP server in place of Resend
