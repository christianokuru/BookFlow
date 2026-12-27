# Database

Neon PostgreSQL, schema in `server/db/schema`, SQL in `server/db/migrations`.

```mermaid
erDiagram
  user ||--o{ session : has
  user ||--o{ account : has
  user ||--o{ business_memberships : joins
  businesses ||--o{ business_memberships : has
  businesses ||--o{ invitations : sends
  businesses ||--|| business_settings : has
  businesses ||--o{ business_hours : opens
  businesses ||--o{ business_breaks : pauses
  businesses ||--o{ availability_exceptions : overrides
  businesses ||--o{ blocked_periods : blocks
  staff_members |o--o{ blocked_periods : "for one or all"
  businesses ||--o{ staff_members : employs
  businesses ||--o{ services : offers
  businesses ||--o{ media_assets : owns
  businesses ||--o{ customers : knows
  customers ||--o{ customer_notes : has
  customers ||--o{ bookings : makes
  services ||--o{ bookings : "booked as"
  staff_members ||--o{ bookings : performs
  bookings ||--o{ booking_status_history : logs
  bookings ||--|| payments : "billed by"
  payments ||--o{ payment_transactions : "ledger"
  bookings ||--o{ email_notifications : announces
  businesses ||--|| subscriptions : "is on"
  plans ||--o{ subscriptions : defines
  businesses ||--o{ subscription_invoices : pays
  businesses ||--o| payout_accounts : "is paid into"
  businesses ||--o{ checkouts : "collects through"
  businesses ||--o| verifications : "is checked in"
  businesses ||--o{ operator_actions : "has history in"
  verifications ||--o{ verification_photos : "holds until decided"
  businesses ||--o{ business_slug_aliases : "was known as"
```

Also: `verification` and `auth_rate_limit` (Better Auth), `request_limits` (counters for public writes).

## Integrity guarantees

| Guarantee | Mechanism |
|---|---|
| No double booking | `bookings_no_overlap`: `EXCLUDE USING gist (staff_id =, tstzrange(starts_at, busy_until) &&) WHERE status IN (pending, confirmed, completed)` |
| No cross-tenant references | Composite foreign keys such as `(business_id, service_id) → services (business_id, id)` |
| Retried submits create one booking or payment | `UNIQUE (business_id, idempotency_key)` |
| Money history cannot be rewritten | Trigger makes `payment_transactions` append-only |
| A gateway payment is counted once | Unique `checkouts.reference`, settled under a row lock; unique `(provider, kind, reference)` in the ledger |
| A shared booking link never leads to another business | Earlier slugs stay reserved in `business_slug_aliases` |
| Emails are not sent twice | Unique `dedupe_key`, also sent to Resend as the idempotency key |
| Old bookings keep their price | Service name, price, deposit and duration are copied onto the booking |

`payments.paid_minor`, `refunded_minor` and `status` are a projection of the ledger, recomputed in the same transaction as each entry.

## Conventions

UUID keys. `timestamptz` for instants, `date` for local dates, minutes from local midnight for opening hours. Money is `bigint` minor units.

## Row-Level Security

Considered and left out of the MVP. Hyperdrive pools connections in transaction mode, so a tenant id would have to be set with `SET LOCAL` inside a transaction around every read, adding round trips to each request. Tenant safety currently rests on per-request membership checks, `business_id` filters in every query, composite foreign keys and isolation tests. If raw SQL access is ever given to third parties or an analytics tool, add RLS first.

## Migrations

```bash
npm run db:generate            # after editing the schema
DATABASE_URL=… npm run db:migrate
```

Use Neon's **direct** (unpooled) URL. Migrations never go through Hyperdrive. `0001_constraints_and_seed.sql` holds what Drizzle cannot express (exclusion constraint, trigger, column-level `SET NULL`) and the plan catalogue.
