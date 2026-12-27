# API reference

JSON over HTTPS. Request bodies and queries are validated by the Zod schemas in `shared/schemas`; response
shapes are the interfaces in `shared/types/api.ts`. Those two folders are the contract.

- **Dates** are ISO-8601 instants (UTC). **Local dates** are `YYYY-MM-DD` in the business timezone. **Money** is integer minor units (kobo). **Times of day** are minutes from local midnight.
- **Errors**: `{ statusCode, message, data: { code, message, fields? } }`. Codes are listed in `server/lib/errors.ts`.
- **CSRF**: every non-GET request under `/api` must carry an `Origin` equal to `APP_URL` (webhooks excepted).
- **Tenancy**: `/api/businesses/:businessId/*` checks membership and permission in the database per request. Non-members receive 404, members without permission 403.

## Account

| Method | Path | Notes | Response |
|---|---|---|---|
| * | `/api/auth/*` | Better Auth (sign-up, sign-in, sign-out, verification, reset) | |
| GET | `/api/me` | Signed-in user and their businesses | `MeDto` |
| GET | `/api/sign-in-options` | Public; which sign-in methods are configured | `{ google }` |
| GET | `/api/slug-available?slug=` | Signed-in; slug check for onboarding | `{ available, reason? }` |
| POST | `/api/businesses` | `createBusinessInput`; creates tenant, settings, Mon–Sat 9–5 hours, owner membership, owner's staff calendar, free subscription | `BusinessDto` (201) |
| GET | `/api/invitations/:token` | Invitation preview | `{ businessName, role, email, expiresAt }` |
| POST | `/api/invitations/accept` | `acceptInvitationInput`; signed-in email must match | `{ businessId }` |

## Business — prefix `/api/businesses/:businessId`

| Method | Path | Permission | Body / query | Response |
|---|---|---|---|---|
| GET | `/` | business:read | | `BusinessDto` |
| PATCH | `/` | business:update | `updateBusinessInput` | `BusinessDto` |
| PUT / DELETE | `/logo` | business:update | raw image body, `Content-Type: image/*`, ≤ 512 KB | `{ logoUrl }` |
| POST | `/media` | services:write | raw image body, as above | `{ id, url }` (201) |
| GET / PATCH | `/settings` | business:read / business:update | `updateSettingsInput` | `SettingsDto` |
| GET / PUT | `/schedule` | schedule:read / schedule:write | `weeklyScheduleInput` | `DayScheduleDto[]` |
| GET / POST | `/exceptions` | schedule:read / schedule:write | `exceptionInput` (upsert by date) | `ExceptionDto[]` / `ExceptionDto` |
| DELETE | `/exceptions/:id` | schedule:write | | 204 |
| GET / POST | `/blocked-periods` | schedule:read / schedule:write | `blockedPeriodInput` | `BlockedPeriodDto[]` / `BlockedPeriodDto` |
| DELETE | `/blocked-periods/:id` | schedule:write | | 204 |
| GET / POST | `/staff` | staff:read / staff:write | `staffInput` | `StaffDto[]` / `StaffDto` |
| PATCH / DELETE | `/staff/:id` | staff:write | `updateStaffInput` | `StaffDto` / 204 (409 if it has bookings: deactivate instead) |
| GET | `/members` | members:read | | `{ members: MemberDto[], invitations: InvitationDto[] }` |
| PATCH / DELETE | `/members/:id` | members:write | `updateMemberInput` | `MemberDto` / 204 |
| POST | `/invitations` | members:write | `inviteInput` | `InvitationDto` (201) |
| DELETE | `/invitations/:id` | members:write | | 204 |
| GET / POST | `/services` | services:read / services:write | `serviceInput` | `ServiceDto[]` / `ServiceDto` (201) |
| PATCH / DELETE | `/services/:id` | services:write | `updateServiceInput` | `ServiceDto` / 204 |
| PUT | `/services/order` | services:write | `reorderServicesInput` | 204 |

## Bookings — prefix `/api/businesses/:businessId`

| Method | Path | Permission | Body / query | Response |
|---|---|---|---|---|
| GET | `/bookings` | bookings:read | `bookingListQuery` | `Page<BookingListItemDto>` |
| POST | `/bookings` | bookings:write | `dashboardBookingInput` | `BookingDetailDto` (201) |
| GET | `/bookings/:id` | bookings:read | | `BookingDetailDto` |
| POST | `/bookings/:id/status` | bookings:write | `changeStatusInput` | `BookingDetailDto` |
| POST | `/bookings/:id/reschedule` | bookings:write | `rescheduleInput` | `BookingDetailDto` |
| GET | `/availability` | bookings:read | `dashboardAvailabilityQuery` (ignores minimum notice; `bookingId` gives slots for moving that booking) | `AvailabilityDto` |

## Customers — prefix `/api/businesses/:businessId`

| Method | Path | Permission | Body / query | Response |
|---|---|---|---|---|
| GET / POST | `/customers` | customers:read / customers:write | `customerListQuery` / `customerInput` | `Page<CustomerListItemDto>` / `CustomerDetailDto` (201) |
| GET / PATCH | `/customers/:id` | customers:read / customers:write | `customerInput` | `CustomerDetailDto` |
| POST | `/customers/:id/notes` | customers:write | `customerNoteInput` | `CustomerNoteDto` (201) |
| DELETE | `/customers/:id/notes/:noteId` | customers:write | author, or admin and above | 204 |

Booking history for a customer is `/bookings?customerId=`.

## Payments, analytics, billing — prefix `/api/businesses/:businessId`

| Method | Path | Permission | Body / query | Response |
|---|---|---|---|---|
| GET | `/payments` | payments:read | `paymentListQuery` | `Page<PaymentListItemDto>` |
| GET | `/payments/:id` | payments:read | | `PaymentDetailDto` |
| POST | `/payments/:id/transactions` | payments:write | `recordPaymentInput` | `PaymentDetailDto` (201) |
| POST | `/payments/:id/refunds` | payments:write | `recordRefundInput` | `PaymentDetailDto` (201) |
| GET | `/analytics` | analytics:read | `analyticsQuery` | `AnalyticsDto` |
| GET | `/subscription` | billing:read | | `SubscriptionDto` |
| POST | `/subscription/change` | billing:write | `changePlanInput`; records a request, never grants a paid plan | `SubscriptionDto` |
| DELETE | `/subscription/change` | billing:write | withdraws the request | `SubscriptionDto` |
| POST | `/subscription/checkout` | billing:write | `changePlanInput`; paid plans only | `CheckoutDto` |
| GET | `/payout-account` | payouts:read | Paused, see [PAYMENTS.md](PAYMENTS.md#why-customers-cannot-pay-online): the writes below except `DELETE` answer 409, and so do the bank routes | `PayoutAccountDto` |
| PUT | `/payout-account` | payouts:write | `bankAccountInput` | `PayoutAccountDto` |
| DELETE | `/payout-account` | payouts:write | | `PayoutAccountDto` |
| GET | `/payout-account/banks` | payouts:write | | `BankDto[]` |
| POST | `/payout-account/resolve` | payouts:write | `bankAccountInput` | `{ accountName }` |
| GET | `/verification` | verification:manage | | `VerificationDto` |
| POST | `/verification/checkout` | verification:manage | | `CheckoutDto` |
| PUT | `/verification/photos/:kind` | verification:manage | Image bytes, up to 512 KB; `id` or `selfie` | `VerificationDto` |
| POST | `/verification` | verification:manage | `verificationInput` | `VerificationDto` |
| GET | `/notifications` | notifications:read | `pagination` | `Page<NotificationDto>` |

## Public (no account)

| Method | Path | Body / query | Response |
|---|---|---|---|
| GET | `/api/plans` | | `PlanDto[]` |
| GET | `/api/public/:slug` | also finds earlier slugs; compare `slug` in the answer | `PublicBusinessDto` |
| GET | `/api/public/:slug/availability` | `availabilityQuery` | `AvailabilityDto` |
| POST | `/api/public/:slug/bookings` | `publicBookingInput` | `CreatedBookingDto` (201) |
| GET | `/api/public/bookings/:token` | signed link | `PublicBookingDto` |
| GET | `/api/public/bookings/:token/availability` | `dateRangeQuery` | `AvailabilityDto` |
| POST | `/api/public/bookings/:token/cancel` | `cancelInput` | `PublicBookingDto` |
| POST | `/api/public/bookings/:token/reschedule` | `customerRescheduleInput` | `PublicBookingDto` |
| POST | `/api/public/bookings/:token/pay` | `payBookingInput`; paused, answers 409 | `CheckoutDto` |
| GET | `/api/checkout/return` | `reference`, added by the gateway | 302 to the booking or billing page |
| GET | `/media/:id` | | image, immutable cache |

## Webhooks

| Method | Path | Authentication |
|---|---|---|
| POST | `/api/webhooks/resend` | Svix signature (`RESEND_WEBHOOK_SECRET`) |
| POST | `/api/webhooks/paystack` | `Paystack-Signature` or `x-paystack-signature` |

## Operator

Only for confirmed addresses in `OPERATOR_EMAILS`. Everyone else gets 404.

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/admin/overview` | | `AdminOverviewDto` |
| GET | `/api/admin/businesses` | `vendorListQuery` | `Page<VendorListItemDto>` |
| GET | `/api/admin/businesses/:businessId` | | `VendorDetailDto` |
| POST, DELETE | `/api/admin/businesses/:businessId/suspension` | `suspendInput` | `VendorDetailDto` |
| POST | `/api/admin/businesses/:businessId/plan` | `vendorPlanInput` | `VendorDetailDto` |
| POST | `/api/admin/businesses/:businessId/notes` | `vendorNoteInput` | `VendorDetailDto` |
| GET | `/api/admin/payments` | `adminPaymentsQuery` | `Page<AdminPaymentDto>` |
| GET | `/api/admin/verifications` | | `VerificationReviewDto[]`, waiting ones first |
| GET | `/api/admin/verifications/:businessId/photos/:kind` | | The image, `no-store` |
| POST | `/api/admin/verifications/:businessId/decision` | `verificationDecisionInput` | `VerificationReviewDto[]` |
