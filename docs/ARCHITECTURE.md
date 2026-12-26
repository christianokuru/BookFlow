# Architecture

```
Browser (Nuxt 3 PWA, Nuxt UI 3)
   │  same-origin JSON, HttpOnly session cookie
Cloudflare Worker (Nitro)
   ├─ middleware/security   headers, Origin check
   ├─ api/*                 parse → authorise → one service call → DTO
   ├─ modules/*             business logic, no HTTP
   ├─ cron */5              reminders, email outbox, cleanup
   │
   ├─ Hyperdrive ──► Neon PostgreSQL   (pooling; query cache disabled)
   └─ fetch ───────► Resend
```

A single Worker serves pages, API and cron. There are no queues, buckets or extra services to operate.

## Decisions

| Decision | Why | Trade-off |
|---|---|---|
| **Nuxt 3 with Nuxt UI 3.3** | The brief mandates Nuxt 3. Nuxt UI 4 declares `nuxt >= 4.1` and refuses to load on 3.x. | Nuxt 3 is past end of life. `compatibilityVersion: 4` is on, so the app already uses the Nuxt 4 layout and the upgrade is mostly dependency bumps. Plan it soon. |
| **`pg` + Drizzle over Hyperdrive** | Cloudflare's recommended driver; Drizzle gives typed SQL and plain migrations. | A small pool is opened per request, because Workers sockets cannot outlive a request. Hyperdrive keeps that cheap. |
| **Hyperdrive caching disabled** | The default 60 s read cache would serve revoked sessions, old permissions and taken slots. | Every read reaches Neon. |
| **Exclusion constraint for double booking** | Correct under any concurrency, for every code path. | Postgres-specific, which is fine here. |
| **Calendars belong to staff, not the business** | A salon with three chairs takes three bookings at 10:00. | One extra id on each booking. |
| **Email outbox in Postgres** | An email exists if and only if the booking committed. Retries survive crashes. | Worst-case delay is one cron interval; normally sent right after the response. |
| **Images in Postgres (≤ 512 KB, resized in the browser)** | No bucket to provision, tenant-safe foreign keys. | Move to R2 once media outgrows the database; only `modules/media` changes. |
| **Custom memberships, not Better Auth's organization plugin** | Role rules, tenant foreign keys and plan limits stay in one place we test. | We own the invitation flow. |
| **Composite tenant foreign keys instead of RLS** | `(business_id, x_id)` keys make cross-tenant references impossible in the schema. Every request already checks membership. | See "Row-Level Security" in [DATABASE.md](DATABASE.md). |
| **Signed booking links (HMAC)** | Customers manage bookings without an account; reminders can rebuild the link. | Links live as long as `BOOKING_LINK_SECRET`; rotating it invalidates all of them. |

## Request lifecycle

1. `middleware/security.ts` sets headers and rejects state-changing calls from other origins.
2. `defineBusinessHandler(permission, …)` loads the session, the membership and the role from the database.
3. Input is parsed with a shared Zod schema. Unknown keys are dropped.
4. One service function runs, in a transaction when it writes more than one row.
5. `ctx.defer()` work (sending email) runs after the response through `waitUntil`, then the pool closes.
