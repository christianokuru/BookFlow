# BookFlow

Online booking for appointment-based businesses: makeup artists, barbers, photographers, tutors, cleaners. Each business gets a public page (`/ada-beauty`) where customers book without an account, and a dashboard for bookings, customers, payments and analytics.

**Live:** https://bookflow.okuruchristian.workers.dev, deployed by Cloudflare on every push to `main`.

**Stack:** Nuxt 4, Nuxt UI 4, Tailwind 4, Better Auth, Drizzle, Neon PostgreSQL through Hyperdrive, Resend, Cloudflare Workers.

## Run it locally

Needs Node 22.12+ (with npm) and PostgreSQL 14+ with the `btree_gist` extension.

```bash
npm install
cp .env.example .env        # set DATABASE_URL to a local database
npm run db:migrate
npm run db:seed                # optional demo business, local databases only
npm run dev
```

The seed creates `demo@bookflow.test` / `demo-password-1` and the page `/ada-beauty`. Without a Resend key, emails (including the verification link) are printed in the terminal.

`npm run db:migrate` and `npm run db:seed` read `DATABASE_URL` from the shell: `export $(grep ^DATABASE_URL .env)`.

To run the production build in the real Workers runtime, copy the app and email variables into `.dev.vars`, export `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`, then `npm run build && npm run preview`.

## Commands

| Command | Does |
|---|---|
| `npm run lint` / `npm run typecheck` | Static checks |
| `npm run test:unit` / `npm run test:integration` | Vitest; integration needs Postgres on `localhost:5433` or `TEST_DATABASE_URL` |
| `npm run build && npm run test:e2e` | Playwright against the built Worker |
| `npm run db:generate` / `npm run db:migrate` | Create / apply migrations |
| `npm run plan:set -- <slug> <plan> --months 1 --reference <ref>` | Activate a plan after a bank transfer |
| `npm run deploy` | Build and deploy |

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Engineering standards](docs/ENGINEERING.md) · [Database and ER diagram](docs/DATABASE.md) · [API](docs/API.md) · [Authentication](docs/AUTHENTICATION.md) · [Security](docs/SECURITY.md) · [Payments](docs/PAYMENTS.md) · [Notifications](docs/NOTIFICATIONS.md) · [Testing](docs/TESTING.md) · [Deployment and environment variables](docs/DEPLOYMENT.md)

## Not included yet

Flutterwave and Stripe, automatic plan renewal and gateway refunds (see [Payments](docs/PAYMENTS.md)), per-staff working hours, and recurring appointments.
