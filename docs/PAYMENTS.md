# Payments and billing

BookFlow keeps two kinds of money apart:

| | Who pays whom | Where it lives |
|---|---|---|
| Booking payments | A customer pays the business | `payments`, `payment_transactions` |
| Subscriptions | The business pays BookFlow | `subscriptions`, `subscription_invoices` |

Today both are recorded by hand. No payment gateway is connected, and there is no checkout or gateway webhook endpoint. The parts that must be right before one is added already exist and are tested.

## Booking payments

Each booking has one `payments` row. `payment_transactions` is the ledger behind it.

- The ledger is append-only, enforced by a database trigger. A mistake is corrected with a refund entry, never an edit. Only a `pending` gateway entry can still change, once, to its final state.
- `paid_minor`, `refunded_minor` and `status` are recalculated from succeeded ledger entries inside the transaction that adds one. No endpoint accepts a status.
- Every ledger write locks the `payments` row first. Two people recording the full amount at the same moment cannot both succeed.
- A payment cannot exceed the outstanding balance, and a refund cannot exceed paid minus refunded.
- A cancelled booking takes no new payments, shows nothing outstanding, and can still be refunded.
- Members can record `cash`, `bank_transfer`, `pos` and `other`. `card` is reserved for gateways.
- Repeating a request with the same `idempotencyKey` returns the existing result. Using the key for another payment, kind or amount is a 409.

Money is integer minor units (kobo) everywhere.

In the payment list, `from` and `to` filter by appointment date. In analytics, revenue is counted on the day the money was received (`occurred_at`), and outstanding is what is owed on uncancelled appointments in the selected range. Both use the business timezone.

## Subscriptions

`plans` is seeded by migration. `server/modules/billing/limits.ts` decides which plan applies and enforces its limits:

- **Bookings** count from the first of the month in the business timezone, by creation date. Cancelled bookings count, otherwise cancelling and rebooking would bypass the limit.
- **Services** count unless deleted. **Staff** count while active, so reactivating a calendar needs the same check as adding one.
- `assertWithinLimit` locks the subscription row, so it must run in the transaction that inserts the new row.

An owner can only *request* a plan. A paid plan starts when the operator confirms the money. A move to free takes effect when the paid period ends. If a paid period ends without renewal, free limits apply immediately and the subscription shows as `past_due`. Nothing the business created is deleted.

### Selling a plan by bank transfer

Find open requests:

```sql
SELECT b.slug, s.plan_id, s.requested_plan_id, s.requested_at, s.current_period_end
FROM subscriptions s JOIN businesses b ON b.id = s.business_id
WHERE s.requested_plan_id IS NOT NULL ORDER BY s.requested_at;
```

After the transfer has arrived in your account:

```bash
DATABASE_URL="<direct Neon URL>" pnpm plan:set ada-beauty starter --months 1 --reference TRF-20260311-001
```

This sets the plan and period, clears the request and records a paid invoice at the list price, in one transaction.

- Renewing the same plan early adds to the time already paid for.
- Changing plan starts a new period immediately. Unused time on the old plan is not credited.
- A reference can be used once per business, so running the command twice does not extend twice.
- `pnpm plan:set <slug> free` ends a paid plan immediately. No invoice is written.

## Going live with Paystack or Flutterwave

What exists in `server/modules/payments`:

| File | Purpose |
|---|---|
| `providers/types.ts` | `PaymentProvider`, the interface an adapter implements: `initialize`, `verify`, `parseWebhook` |
| `providers/signatures.ts` | Webhook authenticity checks for both gateways |
| `settlement.ts` | `openProviderTransaction` stores a pending charge; `settleProviderTransaction` credits a verified one exactly once |

### Steps

1. **Get test keys** and add them to `resolveEnv` in `server/lib/env.ts` and to `.env.example`: `PAYSTACK_SECRET_KEY`, or `FLUTTERWAVE_SECRET_KEY` and `FLUTTERWAVE_SECRET_HASH`. In production set them with `wrangler secret put`. They must never reach the browser.
2. **Write the adapter** in `providers/paystack.ts` or `providers/flutterwave.ts` with `fetch` (no Node SDK, this runs on Workers). Read the gateway's current API reference first.
   - `initialize` starts a hosted checkout with *our* reference. Card details never touch BookFlow.
   - `verify` asks the gateway's API for the transaction and converts the result to a `VerifiedCharge`. Paystack amounts are already in kobo. Flutterwave v3 examples show amounts in naira, so multiply by 100 and round; confirm this with a test charge.
   - `parseWebhook` checks the signature with `providers/signatures.ts` before parsing, then returns the reference.
3. **Add a checkout endpoint** for customers, for example `POST /api/public/bookings/:token/pay`. Identify the booking from the signed token and rate limit it. Calculate the amount on the server (the deposit, or the outstanding balance), call `openProviderTransaction`, then `initialize`. Never accept an amount from the browser.
4. **Add the webhook endpoint** at `/api/webhooks/paystack` or `/api/webhooks/flutterwave`. That prefix is exempt from the Origin check because gateways send none. The handler must:
   1. read the raw body with `readRawBody(event, 'utf8')`;
   2. call `parseWebhook` and answer 401 if the signature is wrong;
   3. call `verify(reference)`;
   4. pass that result, not the webhook body, to `settleProviderTransaction`;
   5. answer 200 for `settled`, `already_settled` and `ignored`. Log and alert on a `CONFLICT`: the gateway holds money that does not match what was requested.
5. **Treat the return page as a status page.** The customer coming back proves nothing. The page may trigger the same verify-and-settle path, but must not mark anything paid itself.
6. **Reconcile.** Webhooks get lost. Add a scheduled task that runs `verify` and `settleProviderTransaction` on `pending` entries older than about 15 minutes.
7. **Decide how refunds work.** The ledger supports refund entries, but nothing calls a gateway's refund API yet. Until it does, refund in the gateway's dashboard and record it in BookFlow with method `other`.
8. **Test with test keys**: success, decline then retry, abandoned checkout, the same webhook twice, a forged signature, a changed amount, a booking cancelled while the customer is paying, and a refund.
9. **Register the webhook URL** in the gateway dashboard, switch to live keys, and make one small real payment and refund.

Subscriptions can later use the same adapter. Store the charge against the subscription, not in `payment_transactions`, which belongs to the business's own customers.

### Webhook signatures

| Gateway | Header | Check |
|---|---|---|
| Paystack | `x-paystack-signature` | hex HMAC-SHA512 of the raw body, keyed with the secret key |
| Flutterwave v3 | `verif-hash` | equals the secret hash set in the dashboard |
| Flutterwave v4 | `flutterwave-signature` | base64 HMAC-SHA256 of the raw body, keyed with the secret hash |

What to confirm before going live (checked December 2026):

- **Paystack** is reported to be introducing a second header, `Paystack-Signature`, with a timestamp and a separate signing secret. Paystack's own documentation could not be opened while this was written, so check which header your account sends. Only `x-paystack-signature` is implemented.
- **Flutterwave v3** is described in Flutterwave's documentation. The hash proves who sent the request but not that the content is intact, which is why step 4 always verifies through the API.
- **Flutterwave v4** follows third-party descriptions of Flutterwave's scheme, which also report that its own samples disagree. Confirm it against a real test delivery before relying on it.
