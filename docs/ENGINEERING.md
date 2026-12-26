# Engineering standards

## Layout

```
app/                Nuxt front end (pages, layouts, components/<domain>, composables, utils)
server/api          Thin HTTP handlers: parse input, call one service function, return a DTO
server/modules/<d>  Business logic per domain. No H3 imports: functions take AppContext + plain input
server/lib          Cross-cutting: context, auth, tenancy, errors, http, crypto, rate limits
server/db           Drizzle schema, client, SQL migrations
shared/schemas      Zod input contracts (used by server and forms)
shared/types        Response DTOs
shared/utils        Pure functions and constants used on both sides (auto-imported)
tests               unit (pure), integration (real Postgres), e2e (Playwright against the Worker)
```

## Rules

- Handlers use `defineApiHandler`, `defineUserHandler` or `defineBusinessHandler(permission, …)`. Nothing under `/api/businesses/[businessId]` may use anything but the last.
- Every tenant query filters on `businessId` taken from the scope, including lookups by primary key. Someone else's row is a 404.
- Services throw `AppError`; never leak raw database errors.
- Use `readBody(event, schema)` / `readQuery(event, schema)`. Never spread unvalidated input into a query.
- Multi-step writes run in one `db.transaction`. Emails are queued with `queueEmail(tx, …)` in that transaction, then `ctx.defer(() => dispatchEmails(ctx))` after commit.
- Money: integer minor units. Time: store instants, compute in the business timezone (Luxon on the server).
- Workers only: no Node-only packages, no module-level sockets or request state.
- Server code imports with relative paths and `import type` for types, so Vitest can load it without Nuxt.
- UI: Nuxt UI 3 components plus Tailwind; theme tokens (`text-muted`, `bg-elevated`, `border-default`) instead of raw colours; `.glass` for panels.
