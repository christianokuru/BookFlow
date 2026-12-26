# Testing

| Suite | Command | Needs |
|---|---|---|
| Unit: pure functions | `npm run test:unit` | nothing |
| Integration: services and API against real Postgres | `npm run test:integration` | Postgres |
| End to end: the built Worker, over HTTP and in a browser | `npm run build && npm run test:e2e` | Postgres, Chromium |
| Unit and integration | `npm test` | Postgres |

## Setup

Postgres 17 with `btree_gist` available, on port 5433 by default. The concurrency tests need more than the default 100 connections:

```bash
docker run -d --name bookflow-test -e POSTGRES_PASSWORD=postgres -p 5433:5432 postgres:17 -c max_connections=300
npx playwright install chromium
```

For another server, set `TEST_DATABASE_URL` to an account that may create databases. Runs create their own databases and drop them afterwards; existing ones are not touched.

## Integration

Each test file gets a private copy of a migrated template database, so files run in parallel. Run one with `npx vitest run --project integration tests/integration/payments.test.ts`.

`tests/helpers/security-app.ts` builds the whole API for the `security-*` tests: every route file on disk, behind the real middleware and with production settings. `security-tenancy.test.ts` lists each tenant route with the roles that may use it. **A new tenant route fails that test until it is added there.**

## End to end

`tests/e2e/harness` starts everything and stops it again: a database, a local server in place of Resend that records emails, and `wrangler dev` running `.output` in workerd with an emulated Hyperdrive. No `.env` is read and no email leaves the machine.

- `tests/e2e/api`: HTTP only. Journeys, cron, webhook, headers, and what only workerd can show (raw paths, edge rate limits).
- `tests/e2e/ui`: a real browser. The whole journey from sign-up to a paid appointment, customer changes, account recovery, roles, and every page at 360 and 1280 pixels.

```bash
npx playwright test --project ui             # one part
npx playwright test --ui                     # step through
E2E_WORKER_LOG=worker.log npm run test:e2e      # keep the Worker's output
```

Good to know:

- The tests use the bundle that is there. Run `npm run build` after changing code.
- Each test uses its own IP address and business, because rate limits and plan limits are real. Locally the Worker accepts `cf-connecting-ip` from the client; on Cloudflare it cannot be set.
- **Every browser test fails on a console error**, including CSP violations. A test that provokes a failed request says so with `problems.allowStatus(409)`.
- Open pages with `visit()`, which waits until the page responds to clicks.

The page checks find missing labels, sideways scrolling, cut-off controls and wrong heading structure. They do not measure contrast or replace trying a screen reader.

Not covered locally: Hyperdrive's pooling, Neon, Cloudflare's own edge rules, and real delivery by Resend. Go through the checks in [DEPLOYMENT.md](DEPLOYMENT.md#6-check) after a deploy.

## CI

`.github/workflows/ci.yml` runs lint, type check and dependency audit in one job, and unit, integration, build and end-to-end tests in another.
