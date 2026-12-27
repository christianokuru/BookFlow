# Payments and billing

BookFlow keeps two kinds of money apart:

| | Who pays whom | Where it lives |
|---|---|---|
| Booking payments | A customer pays the business | `payments`, `payment_transactions` |
| Subscriptions | The business pays BookFlow | `subscriptions`, `subscription_invoices` |

Subscriptions can be paid online through Paystack once its key is set. **Booking payments are recorded by hand: deposits and online payment for customers are switched off.**

## Why customers cannot pay online

A payment used to go straight to the business's bank account, so a fake business could collect deposits and disappear. `BOOKING_PAYMENTS` in `shared/utils/features.ts` is therefore `false`. While it is:

- no service asks for a deposit, whatever was saved for it, and bookings are not held back for one;
- the server refuses to start a booking payment or connect a bank account;
- customers read that they pay after the service and should not send money before it;
- a booking payment started earlier is still verified and recorded.

BookFlow does not settle disputes; the terms leave them to the customer and the business.

Turning the constant on brings the old flow back, with the same risk. First change it to hold the money: collect without a split, pay the business by transfer after the customer confirms or a waiting period passes, and refund when the business cancels. Check with Paystack and a lawyer what holding customers' money requires. The code paths below stay tested with the constant switched on.

## Booking payments

Each booking has one `payments` row. `payment_transactions` is the ledger behind it.

- The ledger is append-only, enforced by a database trigger. A mistake is corrected with a refund entry, never an edit.
- `paid_minor`, `refunded_minor` and `status` are recalculated from succeeded ledger entries inside the transaction that adds one. No endpoint accepts a status.
- Every ledger write locks the `payments` row first. Two people recording the full amount at the same moment cannot both succeed.
- A payment recorded by hand cannot exceed the outstanding balance, and a refund cannot exceed paid minus refunded.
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

With online checkout, a paid plan starts when the payment is verified. Without it an owner can only *request* a plan, which starts when the operator confirms the money. A move to free takes effect when the paid period ends. If a paid period ends without renewal, free limits apply immediately and the subscription shows as `past_due`. Nothing the business created is deleted.

### Selling a plan by bank transfer

Find open requests:

```sql
SELECT b.slug, s.plan_id, s.requested_plan_id, s.requested_at, s.current_period_end
FROM subscriptions s JOIN businesses b ON b.id = s.business_id
WHERE s.requested_plan_id IS NOT NULL ORDER BY s.requested_at;
```

After the transfer has arrived in your account, use **Change plan** on the vendor's page in `/admin`, or do the same from a terminal:

```bash
DATABASE_URL="<direct Neon URL>" npm run plan:set -- ada-beauty starter --months 1 --reference TRF-20260311-001
```

This sets the plan and period, clears the request and records a paid invoice at the list price, in one transaction.

- Renewing the same plan early adds to the time already paid for.
- Changing plan this way starts a new period immediately. Unlike an online payment, it does not credit unused time.
- A reference can be used once per business, so running the command twice does not extend twice.
- `npm run plan:set -- <slug> free` ends a paid plan immediately. No invoice is written.

## The Verified badge

A business pays ₦5,000 once (`VERIFICATION_FEE` in `shared/utils/constants.ts`), sends its details and is reviewed by hand at `/admin`.

```
paid → details_needed → submitted → approved
             ▲              ├─────→ refused ─┐
             └── ask again ─┴──── reopen ────┘
```

The fee covers the check, whatever the result, and is never charged twice. If someone does pay twice, `[verification] paid twice` is logged with the reference to refund. The badge is hidden when the business changes its name or the checked person stops being an owner; it can then send its details again for free.

## Online checkout

Used for plans and the Verified badge. Everything about booking payments, deposits and payouts in this section is paused, see above.

Paystack is connected through `PaymentProvider` (`server/modules/payments/providers/types.ts`). Everything outside `providers/` is independent of the gateway. Without `PAYSTACK_SECRET_KEY` there is no checkout: payments are recorded by hand and plans are requested.

```
start.ts    server works out the amount → row in `checkouts` with our reference → hosted payment page
                                                     │
webhook ─────────┐                                   ▼
return page ─────┼─→ confirmCheckout → gateway.verify(reference) → settleCharge (settle.ts)
cron, 5 minutes ─┘
```

- The browser sends only `deposit` or `balance`, or a plan id. It never sends an amount.
- Neither the return page nor the webhook body is believed. Both only name a reference; the facts come from the gateway's API.
- `settleCharge` locks the checkout, compares amount and currency, and acts once per reference however many reports arrive.
- Money received is always recorded, even if the booking was cancelled meanwhile, so it can be refunded.
- When automatic confirmation is on, a pending booking is confirmed once the deposit is covered.
- The cron looks at an unpaid checkout after about ten minutes, one hour and one day.
- An open checkout is reused for 30 minutes, so pressing Pay twice leads to the same page.

### Who receives what

The owner connects a bank account under Settings → Online payments. BookFlow creates a Paystack subaccount and stores its code, the bank, the account name and the last four digits. The full number is not stored. All owners get an email when the account changes.

| Part of a booking payment | Goes to |
|---|---|
| BookFlow fee: `plans.online_fee_minor`, at most 5% of the payment | BookFlow |
| Paystack's fee | Paystack, paid by the business |
| The rest | The business's bank account |

Fees per payment are Free ₦200, Starter ₦100, Professional ₦50, Business ₦0. Change them with an `UPDATE` on `plans`; the cap is `MAX_ONLINE_FEE_PERCENT` in `shared/utils/payments.ts`. The interface reads both. A plan payment goes entirely to BookFlow.

A paid plan runs for one month or one year and does not renew by itself. A year costs ten months (`shared/utils/plans.ts`); the browser says how long, the server knows the price. Transfers entered in `/admin` or with `plan:set` get the same yearly price. Renewing early adds the time to the end. Changing plan converts the unused time into time of the same value on the new plan, at monthly list prices.

Owners get an email five days before the end, a day before and once the plan has ended (`modules/billing/reminders.ts`).

### Switching it on

Paystack's documentation could not be opened by the tools used to build this. The adapter follows the types of Paystack's own SDK and published summaries of the documentation, and has been tested only against a stand-in (`tests/e2e/harness/paystack.ts`). Do these steps with **test keys** first:

1. `npx wrangler secret put PAYSTACK_SECRET_KEY`, and `PAYSTACK_WEBHOOK_SECRET` if the dashboard shows a webhook signing secret (`whsec_…`).
2. Set the webhook URL in the Paystack dashboard to `https://<your-domain>/api/webhooks/paystack`.
3. Pay for a plan with a test card and check that it starts.
4. Once booking payments are back: connect a bank account to a test business and pay a deposit. In the Paystack dashboard, check that the transaction's split shows BookFlow's fee for the main account, the rest for the subaccount, and Paystack's fee charged to the subaccount.
5. Try a declined card, an abandoned payment and a resend of the webhook.
6. Repeat with live keys and one small payment and refund.

Both webhook signatures are accepted: `Paystack-Signature` (time-limited, needs `PAYSTACK_WEBHOOK_SECRET`) and the older `x-paystack-signature` (keyed with the secret key).

### Not included

- **Refunds.** Refund in the Paystack dashboard, then record it in BookFlow with method `other`. Chargebacks are recorded the same way.
- **Currencies other than NGN** for booking payments.
- **Automatic renewal** of plans.
- **Releasing unpaid bookings.** A booking that waits for a deposit holds its time until someone cancels it.

### Adding Flutterwave or Stripe

1. Write `providers/<name>.ts` implementing `PaymentProvider`, with `fetch`. Convert amounts to minor units there; Flutterwave v3 reports naira, not kobo.
2. Read its keys in `server/lib/env.ts` and return it from `findGateway` in `providers/index.ts`. Choosing a gateway per currency belongs there too. `payout_accounts` holds one account per business, tied to one gateway.
3. Copy `server/api/webhooks/paystack.post.ts`. The `/api/webhooks/` prefix is exempt from the Origin check.
4. Run `checkout.test.ts` and `security-payments.test.ts` against a stand-in for it.

Signature checks for Flutterwave v3 (`verif-hash`) and v4 (`flutterwave-signature`) already exist in `providers/signatures.ts`. The v4 one follows third-party descriptions, so confirm it with a real test delivery.

## BookFlow's income

`/admin/payments` lists what vendors paid to BookFlow: plans, badges and its fee on booking payments (`modules/admin/income.ts`). A checkout remembers whether it was started with test keys (`checkouts.is_test`); those are shown but never added up. Plans given for free have no invoice. **Not finished** lists vendors who opened the payment page in the last 30 days and did not pay.
