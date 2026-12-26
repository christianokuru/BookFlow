# Authentication and authorization

Better Auth 1.7 with email and password, mounted at `/api/auth/*` (`server/lib/auth.ts`). An instance is created per request because database sockets are per request on Workers.

| Control | Setting |
|---|---|
| Password hashing | scrypt through `node:crypto` (native on Workers) |
| Password length | 10 to 128 characters |
| Email verification | Required before the first sign-in; link valid 24 h |
| Password reset | Single-use link, valid 1 h; signs out every session |
| Session | Random token in an HttpOnly, SameSite=Lax, Secure cookie; 7 days, renewed daily |
| Revocation | Immediate: no session cookie cache, no Hyperdrive cache |
| Brute force | Per-IP limits in Postgres: sign-in 5/min, sign-up 10/h, reset 5/h, verification 5/h |

## Roles

| | Owner | Admin | Staff |
|---|---|---|---|
| Bookings, customers, notes | ✓ | ✓ | ✓ |
| View services, schedule, team calendars | ✓ | ✓ | ✓ |
| Edit profile, services, schedule, staff | ✓ | ✓ | |
| Payments, analytics, email log | ✓ | ✓ | |
| Invite and manage members | everyone | staff only | |
| Change plan | ✓ | | |

The matrix is `shared/utils/permissions.ts`. The server enforces it in `defineBusinessHandler`; the interface only uses it to hide controls. The business id in a URL is a selector, never proof of access.

Customers have no accounts. Their booking link contains an HMAC-signed token that grants access to that one booking.
