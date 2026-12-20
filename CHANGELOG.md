# Changelog

All notable changes to this repository are recorded here. Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versions follow [Semantic Versioning](https://semver.org/); v1.0.0 is tagged at the end of Phase 15.

## [Unreleased]

### Security

- Phase 15: release audit over the OWASP API Top 10 (status table in `docs/SECURITY.md`). Image uploads decode
  at most two at a time per process with eight waiting, then answer 503 with `Retry-After`; PDF rendering
  shares the limiter. Log redaction also covers phones, hashes, cookies and authorization headers.
- Phase 15: the API signs MinIO requests as its own bucket-scoped user, created by the `minio-init` compose
  service; MinIO's root user stays in `minio.env` in production.

### Performance

- Phase 15: trigram indexes for admin order search (number, phone, name) and customer names,
  `Order(status, createdAt)` and `AuditLog(action, createdAt)`; plans before and after in `docs/performance.md`.

### Operations

- Phase 15: `release.yml` builds the image on `v*` tags and pushes it to GHCR (version, major.minor, latest).
- Phase 15: `scripts/backup.sh` (pg_dump + media bucket mirror into dated folders, checksums, retention) and
  `scripts/restore.sh`, tested by a full restore.
- Phase 15: `docker-compose.prod.yml` (api, postgres, redis, minio, frontend, nginx, certbot), the Nginx config
  for mrittikacateringservice.com, api. and media., and `docs/deployment.md`.

### Fixed

- `GET /business-profile` and invoice PDFs no longer fail with a 500 when several requests read the profile at
  once (Prisma batched them into an `IN` filter, which Boolean fields reject).

### Added

- bKash online payment: `GET /payments/methods`, `POST /payments/bkash` and its callback, the `OnlinePayment` model
  (migration `online_payments`) and the env variables `BKASH_*` and `API_PUBLIC_URL` (ADR 0012).
- Chat assistant: `GET` and `POST /chat`, admin settings with sealed API keys (`GET`, `PUT /admin/chatbot`,
  `POST /admin/chatbot/check`) and the env variables `CHATBOT_AGENT_URL`, `CHATBOT_AGENT_TOKEN` and
  `SETTINGS_ENCRYPTION_KEY` (ADR 0011).
- Customer wishlist: `GET`, `PUT` and `DELETE /customers/me/wishlist/{productId}` and
  `POST /customers/me/wishlist/merge` to sync the browser's list after sign-in; new `CustomerWishlistItem` model
  (migration `customer_wishlist`).
- Session hint cookies `mcs_staff` and `mcs_customer` (`1`, `Path=/`), set and cleared with the refresh cookies
  so the website's middleware can guard routes; they grant nothing (ADR 0008, SECURITY.md).
- Phase 7: inventory items, stock movements (opening, consumption, waste, adjustment; kitchen limited to today's
  consumption and waste), stock statement with values and low stock, nightly snapshots and `pnpm stock:snapshot`.
- Phase 7: suppliers, purchases with lines that move stock, same-day edits, supplier payments and the creditor
  ledger; expenses, recurring expenses posted nightly without doubles, rider payouts.
- Phase 7: reports: Daily Cash Book, Daily Accounts and Stock Statement as JSON, Excel and PDF in the owner's
  column order; P&L, sales by item and category, riders, zones and dashboard figures.

- Phase 6: checkout (`POST /checkout`, quote) with server pricing, `PRICE_CHANGED` on a stale cart,
  Idempotency-Key replay, lead-time and same-day rules from the settings, guest or customer accounts, gap-free
  `MCS-000001` numbers; orders start PENDING_CONFIRMATION with the delivery charge pending.
- Phase 6: order state machine with history and audit; admin list/filters/counts/CSV, detail with a WhatsApp
  link, phone orders, line edits, delivery charge and discount, rider assignment, cancellation; payments with
  advances and refunds and derived paid/due/paymentStatus; kitchen and rider routes scoped in the query;
  public tracking and customer order history.
- Phase 6: event bookings (request, quote, confirm into an order with the advance, complete, cancel, monthly
  calendar).
- Phase 6: notifications through a BullMQ queue and an outbox table, SMS and email templates in Bangla and
  English; invoice and kitchen-ticket PDFs rendered by headless Chromium with Bangla shaping (ADR 0010).

- Phase 5: public catalog (category tree with counts, product list with filters, search in Bangla and English,
  sort, pagination; product detail with variants, dala contents and related products), program and set menus,
  hero slides, gallery, pages, approved reviews with a rating summary, delivery zones, business profile and
  public site settings. Public reads are cacheable (`s-maxage`, ETag, cache tags, `GET /cache/versions`).
- Phase 5: admin CRUD for categories (two levels), products (variants, dala contents, duplicate, stock status,
  reorder, bulk price preview/apply), menus, slides, albums, pages, reviews (approve, reject), settings registry,
  business profile, zones and riders; every change is audited and bumps the cache tags it touches.
- Phase 5: self-hosted image storage (ADR 0009): MinIO in docker-compose, `StorageProvider` for MinIO, S3 or
  local disk, multipart uploads checked by content, metadata stripped, WebP variants 400/800/1600 px.
- Phase 5: Bangla → Latin slugs, `Product.priceFrom` for price filter and sort.

- Phase 4: staff sign-in (email + argon2id password) with 15-minute access tokens and rotating opaque refresh
  tokens in the httpOnly `mcs_rt` cookie; reuse detection revokes the session family; `tokenVersion` ends all
  sessions on logout-all, password change, role change, deactivation and reset.
- Phase 4: customer SMS sign-in (6-digit codes stored as HMAC, 5 minutes, 5 attempts, per-phone and per-IP
  limits, no enumeration) with the `mcs_crt` cookie; `SmsProvider` with a development console provider.
- Phase 4: global auth guard (protected by default, staff audience by default), permission map in
  `src/common/auth/permissions.ts` with `@Permissions` / `@Roles`, CSRF guard on cookie routes, sign-in backoff
  and temporary lock, Redis-backed rate limiting.
- Phase 4: `/customers/me` profile and addresses; `/admin/staff` (temporary passwords, last SUPER_ADMIN
  protection, rider links); `/admin/customers` (phone or name search, block/unblock, notes); audit interceptor
  with secret redaction and `/admin/audit`.
- Phase 4: sign-in backoff per account and client network with an account-wide hourly cap, counted atomically
  before the password check; `pnpm auth:unlock`; site-wide OTP SMS cap.
- Phase 4: migration `auth_hardening`; `docs/SECURITY.md`, `docs/API_SPEC.md`, `docs/SRS.md`, ADRs 0006–0008; e2e
  suites for staff auth, customer OTP, the role matrix, admin and addresses with coverage thresholds.
- Phase 3: complete Prisma schema in `prisma/schema/*.prisma`: 42 models and 19 enums for identity, catalog,
  menus, orders, delivery and events, inventory and purchases, expenses, content and system; UUIDv7 ids,
  `Decimal(12,2)` money, `Decimal(12,3)` stock quantities.
- Phase 3: migrations `init_schema`, `search_trgm` (pg_trgm and GIN trigram indexes on product names and customer
  phone) and `check_constraints` (55 checks: non-negative money, order total formula, delivery charge before
  confirmation, dala person counts, rating 1–5, phone format, stock sign and closing formula).
- Phase 3: soft-delete client extension, exposed as `PrismaService.db`.
- Phase 3: `pnpm db:seed` (idempotent reference data with flagged placeholders) and `pnpm db:seed:demo` (one
  demo cash book and stock day, blocked in production).
- Phase 3: database e2e suite (migrations, drift, indexes, constraints, soft delete, seeds, demo totals, decimal
  precision); `docs/DATABASE_SCHEMA.md` with ERD; ADRs 0003–0005.
- Phase 2: NestJS 12 application (ESM) with Zod-validated configuration that lists every bad key at startup.
- Phase 2: Prisma 7 with the pg adapter (schema has no models yet), Redis client, `/api/v1/health` (database,
  Redis, memory; 503 when a dependency is down) and `/api/v1/health/live`.
- Phase 2: uniform error responses with `code` and `requestId`, request ids, pino logging with redaction,
  helmet, CORS allowlist, compression, 1 MB body limit, global rate limiting, request timeout, list envelope.
- Phase 2: Swagger UI at `/api/docs` and `pnpm openapi:export` writing `docs/api/openapi.json`.
- Phase 2: Dockerfile (non-root, healthcheck, migrations on start) and docker-compose for postgres, redis and api.
- Phase 2: ESLint with typescript-eslint type-checked rules; Vitest unit tests; e2e tests on Testcontainers.
- Phase 2: CI jobs for quality, tests, build (including the Docker image) and the OpenAPI contract check.
- Phase 2: `docs/architecture.md`.
- Phase 1: project plan, business rules, ADRs 0001–0002, progress tracker and phase-01 plan in `docs/`.
- Phase 1: contributor workflow with per-phase plans, review and release checklists.
- Phase 1: Prettier, Husky, lint-staged and commitlint; CI, CodeQL and Dependabot workflows; PR and issue templates.
- Phase 1: pnpm 12.15.0 with exact version pinning, Node 24.22.1 LTS.

### Changed

- Phase 7: `NOTIFICATIONS_WORKER` is now `QUEUE_WORKERS` (it also runs the nightly accounts jobs).

- Phase 6: new permission `orders:prepare` (KITCHEN; confirm with owner); public routes may read an optional
  customer token; PDFs use Chromium instead of pdfkit, email has no provider yet (ADR 0001, Phase 6 revisions).

- Phase 5: Cloudinary is not used; image rows store a storage key and size (migration `media_storage`).

- Phase 4: `docs/rbac.md` is the permission map (checked by a test); `JWT_REFRESH_SECRET` / `JWT_REFRESH_TTL`
  replaced by `STAFF_REFRESH_TTL` / `CUSTOMER_REFRESH_TTL`; `JWT_ACCESS_SECRET` and `OTP_PEPPER` are required; the
  seed creates the first SUPER_ADMIN only while none exists.
- Phase 4: supplier due includes the amount paid at purchase (business-rules §4.5); accepted domain decisions in
  ADR 0006.
- Phase 3: argon2 is installed in Phase 3 for the seed; prisma-erd-generator is not used (ADR 0001, "Phase 3
  revisions"). The seed admin variables are `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`.
- Phase 2: tests use Vitest instead of Jest, and validation uses Nest 12's built-in Standard Schema support
  instead of nestjs-zod (ADR 0001, "Phase 2 revisions").
