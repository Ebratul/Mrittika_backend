# Security

How the API authenticates staff and customers, what it protects against, and the trade-offs behind the
choices. Roles and permissions: [rbac.md](rbac.md). Endpoint details: [API_SPEC.md](API_SPEC.md).

## Accounts and credentials

| Subject  | Signs in with                   | Stored                                                                        |
| -------- | ------------------------------- | ----------------------------------------------------------------------------- |
| Staff    | Email + password                | argon2id hash (m = 64 MiB, t = 3, p = 4; `src/common/auth/argon2-options.ts`) |
| Customer | 6-digit SMS code to their phone | HMAC-SHA256(code, `OTP_PEPPER`); the code itself is never stored              |

**Staff passwords** need 10–128 characters, must not be on the bundled common-password list, and must not
contain the email's local part or the user's name. There are no composition rules (NIST SP 800-63B). New
accounts and admin resets get a 16-character temporary password, shown once; the account can only change it
(and read `/auth/me`, sign out) until it does.

**Customer codes** come from `crypto.randomInt`, live 5 minutes (`OTP_TTL_SECONDS`), allow 5 attempts, and are
single-use; a new request invalidates earlier codes. Codes go straight to the SMS provider and never through
the `Notification` outbox.

**Demo customer.** In development and test, `DEMO_CUSTOMER_PHONE` names one number that receives no SMS and
signs in through the normal `POST /auth/customer/otp/verify` with the fixed `DEMO_CUSTOMER_CODE` (compared in
constant time; CSRF-protected and throttled like any verify). A wrong code, or the demo code for any other number,
gets the usual `401 INVALID_OTP`; each demo sign-in is logged at warn level, and the API refuses to start in
production while either variable is set.

## Tokens

| Token            | Format                                                                   | Lifetime                                     | Where                                                   |
| ---------------- | ------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------- |
| Staff access     | JWT HS256, `aud: staff`, `iss: mrittika-api`, `typ`, `tv`, `role`, `jti` | 15 min (`JWT_ACCESS_TTL`)                    | `Authorization: Bearer`, kept in memory by the frontend |
| Customer access  | JWT HS256, `aud: customer`, `typ`, `tv`, `jti`                           | 30 min (`CUSTOMER_ACCESS_TTL`)               | same                                                    |
| Staff refresh    | 32 random bytes, base64url; DB stores sha256                             | 7 days per sign-in (`STAFF_REFRESH_TTL`)     | cookie `mcs_rt`                                         |
| Customer refresh | same                                                                     | 30 days per sign-in (`CUSTOMER_REFRESH_TTL`) | cookie `mcs_crt`                                        |

Refresh tokens are opaque ([ADR 0007](adr/0007-opaque-refresh-tokens.md)). Each sign-in starts a **family**;
`POST /auth/refresh` swaps the token for a successor in the same family with the same absolute expiry.
A successor is derived from the token it replaces (HMAC under a server key), so two tabs that refresh with the
same cookie at the same moment both receive the very same successor and the browser ends up with one value.
That holds for exact races and for a duplicate within 10 seconds. Presenting a rotated token later than that is
treated as theft: the whole family is revoked and `auth.refresh.reuse` is audited.

Every access token carries `tv`, the account's `tokenVersion`. The auth guard loads the account on each
request and rejects the token when the version differs, the staff account is inactive or removed, or the
customer is blocked. Logging out everywhere, changing or resetting a password, changing a role, deactivating
a user and blocking a customer all bump the version, so existing access tokens stop working at once rather
than at expiry.

## Cookies and CSRF

Cookies: `HttpOnly`, `Secure` (required in production via `COOKIE_SECURE`), `SameSite=Lax`,
`Path=/api/v1/auth`, `Domain=COOKIE_DOMAIN` (host-only when empty), `Expires` = the family's expiry. Only the
auth routes ever receive them. Staff and customer sessions use separate cookies, so one browser can hold both
([ADR 0008](adr/0008-cookies-and-csrf.md)).

Session hint cookies `mcs_staff` (staff) and `mcs_customer` (customer) hold the constant `1` with the same
flags and expiry as their refresh cookie, but `Path=/`, so the website's middleware can see that a session
probably exists and redirect before rendering a protected page. They are set and cleared together with the
refresh cookie (sign-in, refresh, password change; logout, logout-all, failed refresh). They carry no secret and
grant nothing: no route reads them, every API call still needs an access token, and a forged or stale hint only
changes which page the website renders first before its refresh fails.

Routes that read or set a refresh cookie (`/auth/staff/login`, `/auth/customer/otp/verify`, `/auth/refresh`,
`/auth/logout`) also require:

1. `X-Requested-With: mcs`, a non-simple header, so a cross-origin page cannot send it without a CORS preflight,
   and the preflight only succeeds for origins in `CORS_ORIGINS`;
2. an `Origin` header (or, when a browser omits it, the `Referer`'s origin) that is in `CORS_ORIGINS`.

Failures answer 403 `CSRF_FAILED`. Bearer-token routes need no CSRF check: browsers never attach that header
on their own.

## Rate limits and brute force

| Where                                                  | Limit                                                                                               | Answer                                     |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Every route, per IP                                    | `THROTTLE_LIMIT` per `THROTTLE_TTL` (default 100/min)                                               | 429 `TOO_MANY_REQUESTS`                    |
| Staff login, per IP                                    | 10/min                                                                                              | 429                                        |
| Change password, per IP                                | 10/min                                                                                              | 429                                        |
| Refresh, per IP                                        | 30/min                                                                                              | 429                                        |
| OTP request, per IP                                    | 10/min, and 20/hour per network                                                                     | 429 with `Retry-After`                     |
| OTP request, per phone                                 | 1/min, 5/hour                                                                                       | **202, nothing sent** (no signal)          |
| OTP SMS, whole site                                    | 500/hour                                                                                            | 202, nothing sent, error logged            |
| OTP verify, per IP / per code                          | 10/min / 5 attempts                                                                                 | 429 / 401 `INVALID_OTP`                    |
| Staff login, per account and client network (/24, /64) | 5 free attempts, then 2^(n−5) s between attempts (max 15 min); 20 → 15-minute lock for that network | 429 `TOO_MANY_ATTEMPTS` with `Retry-After` |
| Staff login, per account (all networks)                | 50 attempts/hour                                                                                    | 429 `TOO_MANY_ATTEMPTS` with `Retry-After` |

Counters live in Redis, so they hold across restarts and instances. The per-IP throttle **fails open** when
Redis is unreachable (an outage of the counter store must not take the API down); sign-in backoff and OTP limits
fail closed (those routes error until Redis is back).

Per-IP limits need the real client address: behind Nginx set `TRUST_PROXY` (e.g. `1` or `loopback`), otherwise
every client shares the proxy's address and one busy minute limits everyone. The API logs a warning at the first
request that carries `X-Forwarded-For` while `TRUST_PROXY=false`.

### The lockout trade-off

A hard lock after a few failures stops online guessing, but it also lets anyone who knows an email address lock
the owner out of the admin. The design keeps guessing impractical while making that abuse cheap and local:

- **Counted before checking.** Each attempt is reserved atomically in Redis before the password is verified, so a
  burst of parallel requests cannot all pass the check: the sixth of a burst starts the backoff, the rest wait.
  A correct password refunds the attempts of that network.
- **Per account and network.** The strict counter is keyed by the account and the client's /24 (IPv4) or /64
  (IPv6). Someone guessing from elsewhere backs off and locks only themselves; the owner signing in from the
  shop or home network is unaffected.
- **Backoff first, lock late.** After 5 attempts each further one waits 2, 4, 8 … seconds (capped at 15 minutes).
  Twenty in a row take hours, and only then is that network locked out of the account for 15 minutes. Attempts
  inside a wait are refused, even with the correct password, and not counted.
- **A looser account-wide cap** of 50 attempts an hour across all networks limits distributed guessing. Reaching
  it needs many networks; it delays the owner by at most the rest of that hour.
- **Unknown emails get the same counters and the same answers** (and a dummy argon2 verification, prepared at
  startup), so the backoff does not reveal which emails exist.
- **Recovery:** waits and locks expire by themselves; a SUPER_ADMIN's password reset clears every counter of the
  account; `pnpm auth:unlock <email>` (in the image: `node dist/scripts/unlock-login.js <email>`) clears them from
  the server when no SUPER_ADMIN can sign in. Every failure is audited with the IP, the network and a keyed
  reference to the email (never the email itself).

## Enumeration

- Login answers `INVALID_CREDENTIALS` for unknown email, wrong password and inactive account alike, after the
  same argon2 work.
- OTP request always answers 202 with the same body; blocked numbers and per-phone limits are silent, and the SMS
  is sent without waiting for the gateway so a sent code is not measurably slower than a silent path.
- OTP verify answers `INVALID_OTP` for wrong, expired, used and unknown codes and for blocked customers.
- Another customer's address id answers 404, as does any other scoped resource (BOLA).

## Uploads and public content

- Images are uploaded only by staff with `catalog:write` or `content:write`, as multipart with one file of at
  most 5 MB (multer limits: 1 file, 10 fields). The type is read from the first bytes; JPEG, PNG and WebP pass,
  everything else (SVG, GIF, HTML renamed to `.jpg`) gets 422. sharp decodes at most 40 megapixels, so a
  decompression bomb fails instead of exhausting memory.
- Stored files are re-encoded WebP without any metadata (GPS position, camera serial). Keys are random UUIDs
  generated by the API; no client value reaches a storage path, and the local driver also refuses keys that
  leave its directory.
- The bucket allows anonymous `GetObject` only (no listing, no writes), and holds nothing but these variants.
  The API never fetches a URL a client sent.
- Reviews: honeypot field, 5 per hour per network (HMAC of the IP), HTML stripped, invisible characters removed,
  hidden until a staff member approves them.
- Settings go through a registry: unknown keys and wrong types are 400, private keys never appear in
  `GET /site-settings`.
- Chatbot API keys are sealed with AES-256-GCM (`SETTINGS_ENCRYPTION_KEY`, the field name as associated data).
  The API returns only their last four characters, and audit and log redaction drop them. A stored key must be
  entered again when the address it is sent to changes, so editing the address cannot leak it. Provider
  addresses are https (http only for localhost) and only a `settings:manage` account can set them.
- `POST /chat` takes 10 messages a minute and 60 an hour per client; replies from the paid model have a daily
  budget set in the admin panel. Providers' error texts are never shown.
- Hero CTA links are a site path (never `//host` or `/\host`) or an https URL. Page bodies are Markdown and
  are not sanitised by the API: the website must render them with raw HTML disabled.
- The MinIO console runs only with `docker-compose.override.yml` (development) and only on 127.0.0.1.
- **Least-privilege storage user.** In production the API signs S3 requests as its own MinIO user, not the
  root user: `MINIO_ROOT_USER`/`MINIO_ROOT_PASSWORD` are only given to MinIO and the one-shot `minio-init`
  service (`docker/minio-init.sh`), which creates the bucket and a user `S3_ACCESS_KEY` whose policy allows
  `CreateBucket`, `GetBucketLocation`, `GetBucketPolicy`, `PutBucketPolicy` and `ListBucket` on the media
  bucket and `GetObject`, `PutObject`, `DeleteObject` on its objects. Nothing else: no other bucket, no admin
  API. In development the root user defaults to `S3_ACCESS_KEY` and the step is skipped.
- **Upload concurrency.** At most two images are decoded at once per API process and eight more wait;
  further uploads get 503 `SERVICE_UNAVAILABLE` with `Retry-After: 5` before any decoding starts. A 40-megapixel
  decode holds about 160 MB, so the cap bounds image memory to roughly 320 MB. PDF rendering uses the same
  limiter (2 at once, 20 waiting).

## Orders, payments and tracking

- **Prices are the server's.** Checkout reads every price from the catalog; client amounts are never stored.
  `expectedSubtotal` is only compared, so a tampered cart gets 409 `PRICE_CHANGED`.
- **Idempotency.** `Idempotency-Key` values are stored as sha256 in Redis for 24 hours with a hash of the body;
  a replay returns the first order, another body with the same key is refused.
- **Tracking needs two facts.** `orderNo` and the order's phone must both match; a wrong phone and an unknown
  number give the same 404. Order numbers are sequential, so the phone is the secret: after 10 misses for a
  phone (or 30 from one client) in an hour, tracking for it answers 429. The route also allows 10 requests a
  minute per client (invoice PDF 5). The invoice fetched this way leaves out the street address and masks the
  phone.
- **Public routes that message a typed phone.** Checkout allows 5 orders and booking 3 requests an hour per
  phone; "order received" and "booking received" messages are capped at 300 an hour site-wide (the order is
  still saved). Per-client limits key IPv4 by address and IPv6 by /64, since one subscriber can rotate through
  a whole /64.
- **Scoped roles in the query.** A rider's routes always filter by the rider linked to the account: another
  rider's order is 404. The kitchen only sees today's confirmed and preparing orders, without prices or
  phone numbers. Customers only see orders on their own account.
- **Money rows.** Order changes, payments and booking moves lock their row (`SELECT … FOR UPDATE`) and re-check
  the status there, so concurrent staff edits apply in turn; a total may not drop below what was paid; paid may not pass the total, a refund not the payment it refunds; a bKash/Nagad/bank
  transaction id is unique per method. Every change is audited.
- **Messages.** The notification outbox holds the template name, language and variables (order number,
  amounts, rider name) and the recipient's phone or email; never codes or tokens. Provider errors are stored,
  message text is not.
- **PDFs.** Rendered from the API's own templates with JavaScript off and no network (ADR 0010); every value is
  HTML-escaped. CSV exports defuse cells that start like spreadsheet formulas.

## Accounts

- Money and stock entries may be dated at most 7 days back and only changed inside that window, so a mistake
  or a misuse cannot rewrite last month's books; older corrections are new entries of today.
- The kitchen enters today's consumption and waste only. Report ranges are capped at 366 days, and PDF
  rendering queues at most 20 documents, beyond which callers get 503.
- Nightly jobs write audit rows without an actor; report exports carry customer phones like the owner's sheet
  (confirm with owner whether exports should mask them).

## Logging and audit

Pino redacts `password`, `passwordHash`, `token`, `tokenHash`, `accessToken`, `refreshToken`, `secret`, `otp`,
`codeHash`, `phone`, `contactPhone`, `authorization`, `cookie` and `set-cookie` fields at the top level, one
level down and inside a `headers` object one level down (an HTTP client error that carries its request). The application never logs tokens, cookies, passwords or codes, and masks phone numbers
(`017****5678`); the access log records request paths without query strings, which can carry search terms such
as phone numbers. The one exception is the **console SMS provider**, which prints messages, codes included, so
a developer can sign in locally; it only exists outside production, and the API refuses to start in
production with `SMS_PROVIDER=console`.

`AuditLog` rows remove every key that looks like a secret (`*password*`, `*hash*`, `*token*`, `code`, …) and mask
phone numbers before they are written. Audited: staff sign-in success and failure, refresh-token reuse,
logout-all, password changes, and every admin mutation (staff, customers, catalog, menus, content, settings,
zones, riders). SUPER_ADMIN reads the log at
`GET /api/v1/admin/audit`.

## Secrets and configuration

All secrets come from the environment, validated at startup (`src/config/env.schema.ts`); the app exits listing
every missing or invalid key. `JWT_ACCESS_SECRET` and `OTP_PEPPER` need 32+ characters
(`openssl rand -base64 48`). Production additionally requires `COOKIE_SECURE=true`, https-only
`CORS_ORIGINS`, Swagger off, and a real SMS provider. Rotating `JWT_ACCESS_SECRET` signs everyone out within
one access-token lifetime; rotating `OTP_PEPPER` invalidates codes in flight.

## Release audit (Phase 15)

A pass over `src/` against the OWASP API Security Top 10 (2023) before the 1.0 release. Severity: **blocker**
(exploitable, must not ship), **major** (fix before release), **minor** (hardening), **ok** (checked, no
issue). Every blocker and major is fixed with a test.

| #   | Area (OWASP)                                      | Finding                                                                                                                                                                                                                                                                                                | Severity | Status                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Resource consumption (API4)                       | Image uploads had no concurrency cap: a staff session could start many 40-megapixel decodes at once and exhaust the VPS's memory.                                                                                                                                                                      | major    | Fixed: `ConcurrencyLimiter` in `MediaService` (2 active, 8 waiting, then 503 + `Retry-After`); unit tests.                                                                                                                                                |
| 2   | Security misconfiguration (API8)                  | The API signed S3 requests with MinIO's root user, so a leaked API key would own the whole object store.                                                                                                                                                                                               | major    | Fixed: `minio-init` creates a bucket-scoped user; production compose keeps root credentials away from the API. Verified against a throwaway MinIO: the user can write and delete in the media bucket, cannot create another bucket or call the admin API. |
| 3   | Resource consumption (API4)                       | The PDF render queue handed a freed slot back by decrementing first, so a newcomer could start a third render while a waiting one resumed.                                                                                                                                                             | minor    | Fixed: PDF rendering uses the same limiter, which hands the slot over directly; unit test.                                                                                                                                                                |
| 4   | Logging                                           | Redaction covered six key names. Headers are not serialised, but an HTTP client error carrying its request, or a raw `phone` field logged by mistake, would have been written in clear.                                                                                                                | minor    | Fixed: redaction list extended (see above); unit test.                                                                                                                                                                                                    |
| 5   | Broken object level authorization (API1)          | `/customers/me/**` (profile, addresses, orders), rider deliveries and the kitchen queue all put the caller (customer id, linked rider id, today's window) in the `where`; another subject's id answers 404. Public tracking needs order number and phone.                                              | ok       | Covered by e2e (`admin-and-customers`, `orders`).                                                                                                                                                                                                         |
| 6   | Broken authentication (API2)                      | argon2id, 15-minute access tokens with `tv` checked on every request, opaque rotating refresh tokens with reuse detection, OTP hashed with a pepper, 5 attempts, 5 minutes; HS256 pinned with issuer and audience.                                                                                     | ok       | —                                                                                                                                                                                                                                                         |
| 7   | Broken object property level authorization (API3) | Every JSON request body schema is `.strict()` (checked over `docs/api/openapi.json`: no object schema without `additionalProperties: false`); responses are mapped DTOs, never Prisma rows.                                                                                                            | ok       | —                                                                                                                                                                                                                                                         |
| 8   | Unrestricted resource consumption (API4)          | Rate limits on login, refresh, change password, OTP request/verify, checkout, booking, tracking, invoice and reviews (table above); 1 MB JSON bodies; 5 MB single-file uploads with magic-byte check and 40-megapixel cap; page size ≤ 50, page ≤ 10 000; report ranges ≤ 366 days; CSV export capped. | ok       | —                                                                                                                                                                                                                                                         |
| 9   | Broken function level authorization (API5)        | Every `/admin` and `/kitchen` route declares a permission; the role → permission table matches `docs/rbac.md`.                                                                                                                                                                                         | ok       | Enforced by `rbac-doc.spec.ts` and `permission-matrix.e2e-spec.ts` (401/403/2xx for every route and role).                                                                                                                                                |
| 10  | Sensitive business flows (API6)                   | Checkout recomputes prices server side, delivery charge is staff-set, idempotency keys, per-phone order/booking caps and a site-wide cap on public-triggered SMS.                                                                                                                                      | ok       | —                                                                                                                                                                                                                                                         |
| 11  | SSRF (API7)                                       | The API fetches no URL a client supplies; PDF pages run offline with JavaScript off; hero CTA links are validated paths or https URLs and only rendered by the website.                                                                                                                                | ok       | —                                                                                                                                                                                                                                                         |
| 12  | Security misconfiguration (API8)                  | helmet (HSTS, nosniff, frame-ancestors), CORS allowlist with credentials, refresh cookies `HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth`, CSRF header + Origin on cookie routes, Swagger and http origins refused in production, `TRUST_PROXY` explicit.                                          | ok       | Production compose sets `TRUST_PROXY=1` behind Nginx and publishes no API port.                                                                                                                                                                           |
| 13  | Error leakage                                     | Unknown errors answer `Internal server error` outside development; Prisma unique and not-found errors map to 409/404 without SQL; health checks report `unreachable` without connection details.                                                                                                       | ok       | Covered by `all-exceptions.filter.spec.ts`.                                                                                                                                                                                                               |
| 14  | Inventory management (API9)                       | Swagger is off in production; `docs/api/openapi.json` is the single published contract; no versionless or debug routes.                                                                                                                                                                                | ok       | —                                                                                                                                                                                                                                                         |
| 15  | Dependencies                                      | `pnpm audit --prod`: no known vulnerabilities (2026-10-27).                                                                                                                                                                                                                                            | ok       | —                                                                                                                                                                                                                                                         |
| 16  | Logging                                           | An unhandled error is logged with its message, and a Prisma validation message can quote the values of the failed call (for example a phone number). The log stays on the server and is never returned.                                                                                                | minor    | Accepted: keep container logs private and rotated (`docs/deployment.md`).                                                                                                                                                                                 |
| 17  | Release                                           | Production refuses to start with the console SMS provider, and no real gateway exists yet (owner has not chosen one).                                                                                                                                                                                  | —        | Open, not a vulnerability: a provider must be added before go-live.                                                                                                                                                                                       |

## Reporting a vulnerability

Email the owner (contact in `BusinessProfile`) rather than opening a public issue.
