# API specification

Conventions shared by every endpoint, the authentication flows, and the error codes. The full machine-readable
contract is [`docs/api/openapi.json`](api/openapi.json) (Swagger UI at `/api/docs` outside production).

## Conventions

- Base path `/api/v1`. JSON bodies only, 1 MB limit.
- Every input is validated; unknown fields in request bodies are rejected with `VALIDATION_FAILED`.
- Phone numbers are accepted in any common spelling (`+880 1712-345678`, `8801712345678`, Bangla digits) and
  returned as `01712345678`.
- Money is a decimal string (`"4675.00"`). Instants are ISO 8601 UTC; business days are `YYYY-MM-DD`.
- Lists: `?page=1&pageSize=12` (`pageSize` ∈ 9, 12, 18, 24, 50) → `{ data, meta: { page, pageSize, total, totalPages } }`.
- Every response carries `x-request-id`; errors repeat it as `requestId`.

## Authentication

| Header / cookie                            | Used by                                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `Authorization: Bearer <jwt>`              | Every non-public route. Staff tokens: `/auth/*`, `/admin/*`. Customer tokens: `/auth/me`, `/auth/logout-all`, `/customers/me/**` |
| Cookie `mcs_rt` / `mcs_crt`                | Staff / customer refresh token; sent by the browser to `/api/v1/auth/*` only                                                     |
| `X-Requested-With: mcs` + allowed `Origin` | Required on `/auth/staff/login`, `/auth/customer/otp/verify`, `/auth/refresh`, `/auth/logout`                                    |

Browser requests to cookie routes must use `credentials: 'include'`.

### Staff

```
POST /auth/staff/login            {email, password}            → 200 {accessToken, expiresIn, user} + Set-Cookie mcs_rt
GET  /auth/me                     Bearer                         → 200 {kind: "staff", …profile, permissions}
POST /auth/refresh                {subject: "staff"} + mcs_rt    → 200 {accessToken, expiresIn} + rotated mcs_rt
POST /auth/staff/change-password  {currentPassword, newPassword} → 200 {accessToken, expiresIn} + new mcs_rt
POST /auth/logout                 {subject: "staff"} + mcs_rt    → 204, cookie cleared
POST /auth/logout-all             Bearer                         → 204, every session ended
```

When `user.mustChangePassword` is true, every route except `/auth/me`, `/auth/staff/change-password` and the
logout routes answers 403 `MUST_CHANGE_PASSWORD`.

Refresh shortly before `expiresIn` runs out, or on any 401 `TOKEN_INVALID`; if the refresh also fails, send the
user to sign in. Tabs refreshing at the same moment with the same cookie all get 200 and the same new cookie.

### Customer

```
POST /auth/customer/otp/request   {phone}                        → 202 {message}   (always the same)
POST /auth/customer/otp/verify    {phone, code}                  → 200 {accessToken, expiresIn, customer} + Set-Cookie mcs_crt
POST /auth/refresh                {subject: "customer"} + mcs_crt → 200 {accessToken, expiresIn}
GET  /customers/me                Bearer                         → 200 profile with addresses
```

The first successful verification creates the customer. Codes: 6 digits, 5 minutes, 5 attempts; at most one SMS
a minute and five an hour per number.

## Endpoints added in Phase 4

| Method | Path                               | Auth / permission    |
| ------ | ---------------------------------- | -------------------- |
| POST   | `/auth/staff/login`                | public, CSRF         |
| POST   | `/auth/refresh`                    | refresh cookie, CSRF |
| POST   | `/auth/logout`                     | refresh cookie, CSRF |
| POST   | `/auth/logout-all`                 | staff or customer    |
| GET    | `/auth/me`                         | staff or customer    |
| POST   | `/auth/staff/change-password`      | staff                |
| POST   | `/auth/customer/otp/request`       | public               |
| POST   | `/auth/customer/otp/verify`        | public, CSRF         |
| GET    | `/customers/me`                    | customer             |
| PATCH  | `/customers/me`                    | customer             |
| GET    | `/customers/me/addresses`          | customer             |
| POST   | `/customers/me/addresses`          | customer             |
| PATCH  | `/customers/me/addresses/{id}`     | customer             |
| DELETE | `/customers/me/addresses/{id}`     | customer             |
| GET    | `/admin/staff`                     | `staff:manage`       |
| POST   | `/admin/staff`                     | `staff:manage`       |
| GET    | `/admin/staff/{id}`                | `staff:manage`       |
| PATCH  | `/admin/staff/{id}`                | `staff:manage`       |
| POST   | `/admin/staff/{id}/reset-password` | `staff:manage`       |
| POST   | `/admin/staff/{id}/deactivate`     | `staff:manage`       |
| POST   | `/admin/staff/{id}/activate`       | `staff:manage`       |
| GET    | `/admin/customers`                 | `customers:read`     |
| GET    | `/admin/customers/{id}`            | `customers:read`     |
| PATCH  | `/admin/customers/{id}`            | `customers:write`    |
| POST   | `/admin/customers/{id}/block`      | `customers:write`    |
| POST   | `/admin/customers/{id}/unblock`    | `customers:write`    |
| GET    | `/admin/audit`                     | `audit:read`         |

## Errors

Every error has this body:

```json
{
  "statusCode": 401,
  "code": "INVALID_CREDENTIALS",
  "message": "Email or password is incorrect",
  "details": null,
  "requestId": "3f0c2a1e-9b7d-4c55-8a51-0f6a4d9e2b11",
  "timestamp": "2026-10-27T09:30:00.000Z"
}
```

| Code                   | Status | Meaning                                                                                  |
| ---------------------- | -----: | ---------------------------------------------------------------------------------------- |
| `VALIDATION_FAILED`    |    400 | Body, query or path failed validation; `details` lists `{path, message}`                 |
| `BAD_REQUEST`          |    400 | Malformed request (e.g. invalid JSON)                                                    |
| `UNAUTHORIZED`         |    401 | No access token                                                                          |
| `TOKEN_INVALID`        |    401 | Access or refresh token invalid, expired, revoked, of the wrong audience, or outdated    |
| `INVALID_CREDENTIALS`  |    401 | Staff sign-in or current password failed (never says which part)                         |
| `INVALID_OTP`          |    401 | Code wrong, expired, used or unknown                                                     |
| `FORBIDDEN`            |    403 | Signed in, but the role lacks the permission                                             |
| `MUST_CHANGE_PASSWORD` |    403 | Temporary password still in use                                                          |
| `CSRF_FAILED`          |    403 | Cookie route without `X-Requested-With: mcs` or from an origin not allowed               |
| `NOT_FOUND`            |    404 | Unknown route or record, including records that belong to someone else                   |
| `REQUEST_TIMEOUT`      |    408 | Handler took longer than `REQUEST_TIMEOUT_MS`                                            |
| `CONFLICT`             |    409 | Unique value taken, or an action not allowed on this record (e.g. deactivating yourself) |
| `LAST_SUPER_ADMIN`     |    409 | The change would leave no active SUPER_ADMIN                                             |
| `PAYLOAD_TOO_LARGE`    |    413 | Body over 1 MB                                                                           |
| `PASSWORD_POLICY`      |    422 | New password rejected; `details` lists the reasons                                       |
| `UNPROCESSABLE`        |    422 | Valid input that the business rules refuse (zone not served, rider link rules)           |
| `TOO_MANY_REQUESTS`    |    429 | Rate limit; may carry `Retry-After`                                                      |
| `TOO_MANY_ATTEMPTS`    |    429 | Sign-in backoff or lock; `Retry-After` and `details.retryAfterSeconds`                   |
| `SERVICE_UNAVAILABLE`  |    503 | Health check failed                                                                      |
| `INTERNAL_ERROR`       |    500 | Unexpected error; the message is generic outside development                             |
