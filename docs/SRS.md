# Software requirements specification

Requirements for mrittikacateringservice.com: a bilingual (বাংলা / English) catering ordering website and the
admin ERP that replaces the owner's Excel cash book, daily accounts and stock statement. Domain rules and
formulas are in [business-rules.md](business-rules.md), roles in [rbac.md](rbac.md), the data model in
[DATABASE_SCHEMA.md](DATABASE_SCHEMA.md). Each requirement names the phase that delivers it (see
[PROGRESS.md](PROGRESS.md)).

Priority: **M** must have for launch, **S** should have, **C** could have.

## 1. Actors

| Actor       | Description                                                                                      |
| ----------- | ------------------------------------------------------------------------------------------------ |
| Visitor     | Browses the catalogue and content without signing in                                             |
| Customer    | Identified by Bangladeshi mobile number; orders as a guest or signs in with an SMS one-time code |
| SUPER_ADMIN | Owner: everything, including staff accounts and settings                                         |
| MANAGER     | Day-to-day operations: orders, bookings, catalogue, content                                      |
| ACCOUNTANT  | Money and stock; reads orders                                                                    |
| KITCHEN     | Today's orders and consumption entry                                                             |
| RIDER       | Own assigned deliveries only                                                                     |

## 2. Functional requirements

### Identity and access

| ID    | Requirement                                                                                                                       | Pri | Phase | Models                                  |
| ----- | --------------------------------------------------------------------------------------------------------------------------------- | --- | ----- | --------------------------------------- |
| FR-01 | Staff sign in with email and password; sessions use a short-lived access token and a rotating refresh token in an httpOnly cookie | M   | 4     | User, RefreshToken                      |
| FR-02 | Every admin route is restricted by role and permission as in rbac.md; scoped roles (RIDER, KITCHEN) only see their own rows       | M   | 4     | User                                    |
| FR-03 | SUPER_ADMIN creates, updates, deactivates staff and resets their passwords; the last active SUPER_ADMIN cannot be removed         | M   | 4     | User, Rider                             |
| FR-04 | Staff change their own password; a password change or "sign out everywhere" ends every other session                              | M   | 4     | User, RefreshToken                      |
| FR-05 | Customers sign in with a 6-digit SMS code sent to their phone; codes expire, allow limited attempts and are rate-limited          | M   | 4     | Customer, OtpCode                       |
| FR-06 | Customers view and edit their profile and saved addresses (each in a delivery zone, one default)                                  | M   | 4     | Customer, CustomerAddress, DeliveryZone |
| FR-07 | Guest checkout creates or reuses the customer by phone number                                                                     | M   | 4, 6  | Customer                                |
| FR-08 | Staff search customers by phone or name, see their addresses and orders, add notes, block and unblock                             | M   | 4, 13 | Customer                                |
| FR-09 | Every mutating admin action is recorded with actor, action, entity, before and after; SUPER_ADMIN can browse the log              | M   | 4     | AuditLog                                |

### Catalogue and menus

| ID    | Requirement                                                                                                       | Pri | Phase | Models                                 |
| ----- | ----------------------------------------------------------------------------------------------------------------- | --- | ----- | -------------------------------------- |
| FR-10 | Admin-managed categories with Bangla and optional English names, icons, images, order and sub-categories          | M   | 5, 12 | Category                               |
| FR-11 | Products (items, combos) with price, compare-at price, stock status, HOT and featured flags, images               | M   | 5, 12 | Product, ProductImage                  |
| FR-12 | Dala packages with one variant per party size (2, 3, 4, 6, 8, 10 persons), each with its own price, plus contents | M   | 5, 10 | Product, ProductVariant, DalaComponent |
| FR-13 | Program Menu tiers BASIC / STANDARD / PREMIUM with item list, per-head price and minimum guests                   | M   | 5, 10 | ProgramMenu, ProgramMenuItem           |
| FR-14 | Set menus with fixed items, per-person price and minimum quantity                                                 | M   | 5, 10 | SetMenu, SetMenuItem                   |
| FR-15 | Shop listing with category filter, price filter, sort, page sizes 9/12/18/24, in-stock filter and text search     | M   | 5, 10 | Product (trigram index)                |
| FR-16 | Images upload to self-hosted storage (MinIO/S3, ADR 0009) as WebP variants and are deleted with their record      | S   | 5     | ProductImage, GalleryImage, HeroSlide  |

### Orders, payments and delivery

| ID    | Requirement                                                                                                                                                           | Pri | Phase | Models                            |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --- | ----- | --------------------------------- |
| FR-20 | Checkout shows the subtotal only ("ডেলিভারি চার্জ পরে যোগ হবে"); the server recomputes prices and creates the order as PENDING_CONFIRMATION without a delivery charge | M   | 6, 11 | Order, OrderItem                  |
| FR-21 | Admin sets the delivery charge (zone's suggested charge as a hint) and confirms; the customer receives the final total by SMS / WhatsApp                              | M   | 6, 13 | Order, DeliveryZone, Notification |
| FR-22 | Orders move through PENDING_CONFIRMATION → CONFIRMED → PREPARING → OUT_FOR_DELIVERY → DELIVERED, or CANCELLED with a reason; every change is logged                   | M   | 6     | Order, OrderStatusHistory         |
| FR-23 | Order numbers MCS-000001… come from a sequence                                                                                                                        | M   | 6     | Counter, Order                    |
| FR-24 | An order takes several payments (cash, bKash, Nagad, bank), advances and refunds; due = total − paid                                                                  | M   | 6     | Payment                           |
| FR-25 | Riders are assigned to orders; riders see and update only their own deliveries; rider payouts are recorded                                                            | M   | 6, 13 | Rider, Order, RiderPayout         |
| FR-26 | Customers track an order by number and phone, and see their order history                                                                                             | M   | 6, 11 | Order                             |
| FR-27 | Program-menu booking requests flow REQUESTED → QUOTED → CONFIRMED → COMPLETED / CANCELLED; a confirmed booking becomes an order                                       | M   | 6, 13 | EventBooking, Order               |
| FR-28 | Invoices / cash memos print as PDF with Bangla text                                                                                                                   | S   | 6     | Order                             |

### Accounts, stock and reports

| ID    | Requirement                                                                                                              | Pri | Phase | Models                                                            |
| ----- | ------------------------------------------------------------------------------------------------------------------------ | --- | ----- | ----------------------------------------------------------------- |
| FR-30 | Daily Cash Book per day in the Excel column order, with totals, exportable to Excel                                      | M   | 7, 14 | Order, OrderItem, Payment, RiderPayout, Purchase, SupplierPayment |
| FR-31 | Daily Accounts per month: sale, persons, purchase columns, expense columns, net; calendar heatmap against a daily target | M   | 7, 14 | Order, Purchase, Expense, SiteSetting                             |
| FR-32 | Purchases by category with lines from inventory items; purchase lines add stock                                          | M   | 7, 14 | Purchase, PurchaseLine, StockMovement                             |
| FR-33 | Suppliers and creditor ledger: due = Σ(total − paid at purchase) − Σ supplier payments                                   | M   | 7, 14 | Supplier, Purchase, SupplierPayment                               |
| FR-34 | Expenses by category; Marketing ৳3,000 and Daily Cost ৳5,050 post automatically each day and can be edited or skipped    | M   | 7     | Expense, ExpenseCategory, RecurringExpense                        |
| FR-35 | Stock statement per day: opening, purchase, consumption, waste, adjustment, closing and value; low-stock warning         | M   | 7, 14 | InventoryItem, StockMovement, StockDaySnapshot                    |
| FR-36 | Reports: P&L by day and month, rider summary, top items; Excel and PDF export                                            | S   | 7, 14 | (derived)                                                         |
| FR-37 | Import of the owner's historical Excel workbooks                                                                         | C   | 7     | (open question)                                                   |

### Content and site

| ID    | Requirement                                                                                               | Pri | Phase | Models                     |
| ----- | --------------------------------------------------------------------------------------------------------- | --- | ----- | -------------------------- |
| FR-40 | Home page hero slider managed by admin                                                                    | M   | 5, 9  | HeroSlide                  |
| FR-41 | Gallery with albums                                                                                       | S   | 5, 9  | GalleryAlbum, GalleryImage |
| FR-42 | Customers submit reviews (rating 1–5); reviews appear after approval                                      | S   | 5, 9  | Review                     |
| FR-43 | About, policy and terms pages, business card (vCard, QR), contact details and map, editable in admin      | M   | 5, 9  | Page, BusinessProfile      |
| FR-44 | Site settings: lead time, payment numbers, sales target                                                   | M   | 5     | SiteSetting                |
| FR-45 | Bangla is the default language, English secondary (`/bn`, `/en`); English falls back to Bangla when empty | M   | 8     | every `*Bn` / `*En` pair   |
| FR-46 | Cart and wishlist kept in the browser; floating WhatsApp and Facebook buttons                             | M   | 11    | —                          |

## 3. Non-functional requirements

| ID     | Area             | Requirement                                                                                                                                          |
| ------ | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-01 | Security         | Passwords hashed with argon2id; refresh tokens, OTP codes and other secrets stored only as hashes; secrets come from validated environment variables |
| NFR-02 | Security         | Access is denied by default; every non-public route needs a valid token and the right permission. OWASP API Top 10 reviewed each phase               |
| NFR-03 | Security         | Rate limits on sign-in, OTP, review and checkout routes; no response reveals whether an account or phone number exists                               |
| NFR-04 | Security         | Helmet headers, CORS allowlist, CSRF protection on cookie-authenticated routes, 1 MB body limit                                                      |
| NFR-05 | Privacy          | Logs never contain tokens, passwords, OTP codes, cookies or full phone numbers; audit records strip secrets                                          |
| NFR-06 | Correctness      | Money is `Decimal(12,2)` and quantities `Decimal(12,3)`; totals are recomputed on the server; formulas match the owner's sample rows                 |
| NFR-07 | Integrity        | The database enforces non-negative amounts, order total and stock formulas, valid enums and phone formats                                            |
| NFR-08 | Auditability     | Price, delivery charge, payment and staff changes are always audited                                                                                 |
| NFR-09 | Performance      | Public catalogue pages p95 < 300 ms server time on the production host; list endpoints are paginated                                                 |
| NFR-10 | Availability     | Health endpoints for liveness and readiness; nightly off-site database backup with a tested restore                                                  |
| NFR-11 | Maintainability  | TypeScript strict; ≥ 80% line coverage on services; every endpoint has an e2e test against real Postgres and Redis                                   |
| NFR-12 | Interoperability | The OpenAPI document is the only contract with the frontend and is regenerated with every endpoint change                                            |
| NFR-13 | Usability        | Bangla-first UI, mobile-first layout, WCAG 2.1 AA on public pages                                                                                    |
| NFR-14 | SEO              | Server-rendered public pages with metadata, sitemap and structured data                                                                              |
