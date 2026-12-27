# Security

What BookFlow protects, how, and what it does not cover. "Proven by" names a test that exercises the control. Tests show that the listed attacks fail; they cannot show that no other attack exists.

## Threat model

**Assets**: customer contact details and booking history, the calendar (no double or fake bookings), payment records, accounts and sessions, booking and invitation links, the reputation of the sending domain, and the platform secrets.

| Actor | Can do | Must not be able to |
|---|---|---|
| Visitor | Read a public page, book, sign up | Read bookings, overbook, use BookFlow to send spam |
| Customer | Open, move and cancel the booking in their link | Reach any other booking, change its price |
| Member of another business | Everything in their own business | See or change anything in yours |
| Staff, admin | What the [role matrix](AUTHENTICATION.md#roles) says | Give themselves or others more |
| Another website | Make a visitor's browser send requests | Act with that visitor's session |
| Forged webhook sender | Reach the endpoint | Change delivery state |

**Entry points**: `/api/auth/*`, `/api/public/*`, `/api/businesses/*`, `/api/invitations/*`, `/api/webhooks/resend`, `/media/:id`, server-rendered pages, emailed links, the cron trigger, and the operator scripts (which need the database URL).

**Trust boundary**: everything from a browser is untrusted, including ids, prices, roles, statuses and `Content-Type`. `cf-connecting-ip` is trusted because Cloudflare sets it and clients cannot.

## Controls

Paths are relative to `server/` unless they start with `shared/` or `app/`.

| Threat | Control | Where | Proven by |
|---|---|---|---|
| Reading or changing another tenant's data | Membership looked up on every request; queries filtered by business; composite foreign keys | `lib/http.ts`, `lib/tenancy.ts`, `db/schema` | `security-tenancy`: every tenant route is discovered from disk and tried by a visitor, an outsider, and an outsider with forged ids |
| Privilege escalation | One permission matrix; the owner cannot be granted, changed or removed; admins manage staff only; losing a role revokes the invitations that person sent | `shared/utils/permissions.ts`, `modules/members` | `security-tenancy`, `members`, `e2e/ui/account` |
| Mass assignment | Zod drops unknown keys; price, status, plan and tenant come from the database | `shared/schemas`, `lib/http.ts` | `security-http`, `security-abuse` |
| CSRF | Strict `Origin` match on state changes, SameSite=Lax cookies, no CORS headers | `middleware/security.ts` | `security-http`; `e2e/api/worker` repeats it on workerd with unnormalised paths |
| Password guessing | 5 sign-ins a minute per address (IPv6: per /64) | `lib/auth.ts` | `security-auth`, `e2e/api/worker` |
| Account enumeration | Same answer for known and unknown addresses at sign-up, sign-in and reset | `lib/auth.ts` | `security-auth`, `e2e/ui/account` |
| Stolen session or password | HttpOnly cookie, Secure on HTTPS, no session cache, a reset ends every session | `lib/auth.ts` | `security-auth`, `e2e/api/journey` |
| Taking over an account through Google | Only addresses confirmed by Google are linked; a password set before the address was confirmed is deleted; state is tied to the browser; Google's tokens are not stored | `lib/auth.ts` | `security-google` |
| Open redirect | Better Auth accepts same-origin targets only; the UI checks `?redirect=` itself | `lib/auth.ts`, `app/utils/safe-redirect.ts` | `security-auth`, `e2e/api/worker` |
| Guessing a booking link | HMAC-SHA256 over the booking id, constant-time comparison | `lib/crypto.ts` | `security-abuse` |
| Stealing an invitation | Random token stored as a hash, single use, expires, bound to a verified address | `modules/members` | `security-tenancy`, `members` |
| Double booking | Exclusion constraint plus a tenant calendar lock | migration `0001`, `modules/bookings` | `security-abuse`, `bookings-constraint`, `e2e/api/journey` |
| Off-grid, past or foreign bookings | The requested instant must be a slot the server would offer | `modules/availability` | `security-abuse` |
| Falsified money records | Row lock, trigger against updates, totals derived from the ledger, no status input | `modules/payments`, migration `0001` | `security-abuse`, `payments` |
| Forged webhook | Signature over the raw body, with a time limit (except Paystack's older header) | `modules/notifications/webhook.ts`, `modules/payments/providers` | `security-http`, `security-payments`, `e2e/api/journey` |
| Faked or repeated online payment | Amount set by the server; every report is checked with the gateway's API for status, amount and currency; settled once under a lock | `modules/checkout` | `security-payments`, `checkout`, `e2e/ui/payments` |
| Fake business collecting money through BookFlow | Deposits and online booking payments are off on the server; customers are told not to pay before the service | `shared/utils/features.ts` | `booking-payments-off`, `e2e/ui/payments` |
| Fake Verified badge | Only an operator's decision grants it; worked out on every read from the checked name and owner; check marks and "verified" are refused in business names | `modules/verification` | `security-verification` |
| Leaking identity documents | Encrypted with AES-256-GCM, bound to business and kind; only operators can open them; deleted with the decision, or after a day if never sent | `modules/verification/photos.ts` | `security-verification` |
| Using the admin area | Confirmed address listed in `OPERATOR_EMAILS`, checked on every request; everyone else gets a 404; every action is logged with who did it | `lib/http.ts`, `modules/admin` | `security-admin`: every admin route is discovered from disk and tried by a visitor and an owner |
| Customer data in the admin area | Its answers hold totals only, never a customer's name, contact or note | `modules/admin/vendors.ts` | `security-admin` |
| Reported fraudster carrying on | A suspended business has no public page, bookings, reminders, checkout or badge, and its owner cannot open another business | `modules/business/suspension.ts` | `security-admin` |
| Diverting payouts | Owner only; the bank's account name is shown first; all owners are emailed | `modules/payouts` | `security-tenancy`, `checkout` |
| Taking over an old booking link | Earlier slugs stay reserved, 5 changes in 30 days | `modules/business/slug.ts` | `business` |
| Script injection | Vue escaping, per-response CSP nonce, escaped JSON-LD | `plugins/csp.ts`, `app/utils/business-seo.ts` | `e2e/api/worker`, `public-pages`; every browser test fails on a CSP violation |
| Header or markup injection in email | Templates take plain text; control characters and link-like names are removed | `modules/notifications/templates` | `security-abuse`, `email-templates` |
| SQL injection | Parameterised queries, escaped LIKE patterns | Drizzle, `modules/*` | `security-http` |
| Malicious upload | Type decided by content, PNG/JPEG/WebP only, 512 KB counted on received bytes, served with `nosniff` and an empty CSP | `modules/media`, `routes/media` | `security-http` |
| Using BookFlow to flood an inbox | See [limits](#limits) | `lib/rate-limit.ts` | `security-auth`, `security-abuse` |
| Leaking internals | Generic 500, log lines without query parameters, link pages sent with `no-store` and `no-referrer` | `lib/errors.ts`, `app/composables/usePrivatePage.ts` | `security-http`, `e2e/api/worker` |
| Secrets in the browser | Read from Worker bindings only, never from public runtime config | `lib/env.ts` | `e2e/api/worker` follows every script it finds and searches it |

Integration tests are `tests/integration/<name>.test.ts`, unit tests `tests/unit/<name>.test.ts`, end-to-end tests `tests/e2e/<part>/<name>.spec.ts`.

### Limits

| What | Limit |
|---|---|
| Public booking | 10 an hour per business and address, 60 an hour per address overall, 5 an hour per business and email |
| Change or cancel through a link | 20 an hour per address |
| Moving one booking | 10 a day for the customer, 10 a day for the business |
| Creating or changing bookings, whole business | 200 an hour |
| Account emails | 6 an hour per recipient and kind |
| Sign-up / reset / resend verification | 10 / 5 / 5 an hour per address |
| Bank account lookups | 20 an hour per user |
| Public reads | 120 a minute per address, counted at each Cloudflare location |

## Residual risks

Known, accepted for now, and worth revisiting as the product grows:

- **The Verified badge rests on a person looking at photos.** A good forgery can pass, and nothing is checked against the NIN or CAC registers. An operator's mailbox or Google account opens the review page, so protect it with two-factor sign-in. Deleted photos remain in Neon's restore history, still encrypted, until it expires. Changing `BETTER_AUTH_SECRET` makes photos that are waiting unreadable: use "Ask again".
- **Other businesses are not checked.** A fake one can still ask a customer for money by phone or WhatsApp. The booking pages warn against it, but BookFlow cannot see or stop it.
- **Suspension is tied to an account.** Someone who signs up again with another address starts clean.
- **An operator account can suspend any vendor and give away plans.** There is one level of operator and no second approval; the log shows what was done.
- **A booking link is a password in a URL.** Whoever has it can see the customer's details and change the booking. It does not expire and cannot be revoked one by one; rotating `BOOKING_LINK_SECRET` revokes all of them. Request logs contain these URLs, so limit who can read them.
- **A stolen owner session can change the payout account.** The email to the owner is the only warning; the password is not asked for again. Re-authentication or a delay before the first payout is the next step.
- **Refunds and chargebacks are not synchronised.** They are made at the gateway and recorded by hand, so the ledger is wrong until someone does.
- **The Paystack adapter has not run against Paystack.** See [PAYMENTS.md](PAYMENTS.md#switching-it-on).
- **Limits are per network, not per person.** Someone with many addresses can still guess passwords slowly, hold slots with fake bookings, or use up a free plan's 30 bookings a month. Businesses can turn booking off. The next step is Cloudflare Turnstile on sign-up and public booking. There is no two-factor sign-in.
- **A public booking is not verified.** Anyone can enter someone else's email address, and that person receives booking emails containing text written by the business. The limits bound the volume, not the content.
- **Mail limits can be used against a person.** Someone with several addresses can use up a recipient's six reset emails an hour.
- **Registering someone else's address.** The owner of the address gets a confirmation email. If they click it without having signed up, the account becomes active with a password they do not know. A password reset takes it back.
- **The CSP does not replace escaping.** The nonce is added to every script tag in server-rendered HTML, so markup injected on the server would receive it too. Never pass user text to `v-html`.
- **No Row-Level Security.** A query without its tenant filter would leak. See [DATABASE.md](DATABASE.md#row-level-security).
- **Ledger rows can be deleted** by anyone with direct database access; the trigger only refuses updates.
- **Images are public** to anyone who has the id. Do not store private files there.
- **Request bodies are read into memory before any check runs**, up to the limit of your Cloudflare plan. Add a WAF rule that blocks large bodies.
- **`style-src` allows inline styles**, which Nuxt UI needs. Scripts do not have this exception.
- **Personal data is kept until it is deleted by hand.** There is no self-service export or erasure. Check what privacy law requires of you (NDPA, GDPR).
- **Dependencies**: `npm audit --omit=dev` still lists moderate advisories.
- **Operators are trusted.** Whoever holds the database URL or Cloudflare access can read and change everything. Use separate accounts with two-factor sign-in.
- **No external penetration test** has been done.

## Dependencies

CI fails on high advisories (`npm audit --omit=dev --audit-level=high`). Read a finding's path before reacting: part of Nuxt's tree runs only while building and is not in the Worker. Remove an entry from `overrides` in `package.json` once the packages above it ask for a fixed version themselves.

## Operating securely

- Generate every secret with `openssl rand -base64 32`. Never reuse one between environments. Rotating `BETTER_AUTH_SECRET` signs everyone out.
- Keep Hyperdrive caching disabled, otherwise revoked sessions and permissions can keep working until the cache expires.
- `APP_URL` must be the exact public origin: the CSRF check, cookies and links depend on it.
- After a suspected leak: rotate the secret, delete all rows of `session`, and check `payment_transactions` and `booking_status_history`, which record who did what.
