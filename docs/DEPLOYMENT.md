# Deployment (Cloudflare Workers + Neon + Resend)

You need a Cloudflare account on the **Workers Paid** plan (password hashing exceeds the free plan's 10 ms CPU limit), a Neon project and a Resend account.

## 1. Database

Copy the **direct** (unpooled) connection string from Neon, then:

```bash
DATABASE_URL="postgresql://…neon.tech/neondb?sslmode=require" npm run db:migrate
```

## 2. Hyperdrive

```bash
npx wrangler login
npx wrangler hyperdrive create bookflow --connection-string="<direct Neon URL>" --caching-disabled
```

`wrangler.jsonc` already holds the id of the production connection. For another account or environment, replace it with the returned id. Keep `--caching-disabled`: the default 60-second cache would serve revoked sessions and taken time slots.

## 3. Resend

Verify your sending domain (SPF, DKIM, and add DMARC). Create a sending-only API key. Add a webhook to `https://<your-domain>/api/webhooks/resend` for the delivered, bounced, complained and failed events, and copy its signing secret.

## 4. Configuration

In `wrangler.jsonc`, set `APP_URL` to the exact public origin and `EMAIL_FROM` to an address on the verified domain. Then:

```bash
openssl rand -base64 32 | npx wrangler secret put BETTER_AUTH_SECRET
openssl rand -base64 32 | npx wrangler secret put BOOKING_LINK_SECRET
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put RESEND_WEBHOOK_SECRET
npx wrangler secret put PAYSTACK_SECRET_KEY
npx wrangler secret put PAYSTACK_WEBHOOK_SECRET
```

The last two switch on online payments. Start with test keys and follow [Switching it on](PAYMENTS.md#switching-it-on). The webhook URL is `https://<your-domain>/api/webhooks/paystack`.

### Google sign-in (optional)

In [Google Cloud](https://console.cloud.google.com/auth/clients), create an OAuth client of type **Web application**:

- Authorised JavaScript origin: `APP_URL`
- Authorised redirect URI: `<APP_URL>/api/auth/callback/google`

Only `openid`, `email` and `profile` are requested. Publish the app under Audience, otherwise only listed test users can sign in. Store both values with `npx wrangler secret put GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. A new domain needs its own origin and redirect URI.

## 5. Deploy

```bash
npm run deploy
```

Or let Cloudflare deploy every push to `main`: Workers → bookflow → Settings → Builds → connect the repository, with build command `npm run build` and deploy command `npx wrangler deploy`. Migrations are not part of it: run `npm run db:migrate` before pushing code that needs them.

## 6. Check

- Register, follow the emailed link, finish onboarding, and book yourself from a phone.
- Cloudflare dashboard → Workers → bookflow → Triggers shows the `*/5 * * * *` cron.
- For a custom domain, add it under Domains & Routes and update `APP_URL` first: the CSRF check and cookies depend on it.

## Environments

Local development uses `.env` and a local Postgres. For staging, use a Neon branch with its own Hyperdrive config and an `env.staging` block in `wrangler.jsonc`; never point staging at the production branch.

## Rollback

`npx wrangler rollback` restores the previous Worker. Migrations are forward-only, so keep them backwards compatible with the running version. Neon's point-in-time restore covers data mistakes.

## Environment variables

| Name | Where | Required | Purpose |
|---|---|---|---|
| `HYPERDRIVE` | binding | production | Database connection |
| `PUBLIC_RATE_LIMITER` | binding | recommended | Edge limit for public reads |
| `DATABASE_URL` | local, migrations | local | Direct Postgres URL |
| `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` | local | for `npm run preview` | Stands in for Hyperdrive |
| `APP_URL` | var | yes | Public origin; used for links, cookies and the CSRF check |
| `BETTER_AUTH_SECRET` | secret | yes | Signs sessions and auth tokens |
| `BOOKING_LINK_SECRET` | secret | yes | Signs customer booking links |
| `EMAIL_FROM` | var | yes | Sender on a verified Resend domain |
| `RESEND_API_KEY` | secret | yes | Without it emails are marked skipped, and nobody can verify an account |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | secret | for Google sign-in | Without both, the button is hidden |
| `OPERATOR_EMAILS` | secret | for the Verified badge | Accounts that may review at `/admin`, separated by commas. Without it or Paystack the badge is not sold |
| `RESEND_WEBHOOK_SECRET` | secret | recommended | Verifies delivery webhooks |
| `PAYSTACK_SECRET_KEY` | secret | for online payments | Without it payments are recorded by hand |
| `PAYSTACK_WEBHOOK_SECRET` | secret | recommended | Verifies `Paystack-Signature` (`whsec_…`) |
