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
| Cookie `mcs_staff` / `mcs_customer`        | Session hint (`1`), `Path=/`, set and cleared with the refresh cookie; for the website's route checks only, never for auth       |
| `X-Requested-With: mcs` + allowed `Origin` | Required on `/auth/staff/login`, `/auth/customer/otp/verify`, `/auth/refresh`, `/auth/logout`                                    |

Browser requests to cookie routes must use `credentials: 'include'`.

### Staff

```
POST /auth/staff/login            {email, password}            → 200 {accessToken, expiresIn, user} + Set-Cookie mcs_rt, mcs_staff
GET  /auth/me                     Bearer                         → 200 {kind: "staff", …profile, permissions}
POST /auth/refresh                {subject: "staff"} + mcs_rt    → 200 {accessToken, expiresIn} + rotated mcs_rt
POST /auth/staff/change-password  {currentPassword, newPassword} → 200 {accessToken, expiresIn} + new mcs_rt
POST /auth/logout                 {subject: "staff"} + mcs_rt    → 204, mcs_rt and mcs_staff cleared
POST /auth/logout-all             Bearer                         → 204, every session ended
```

When `user.mustChangePassword` is true, every route except `/auth/me`, `/auth/staff/change-password` and the
logout routes answers 403 `MUST_CHANGE_PASSWORD`.

Refresh shortly before `expiresIn` runs out, or on any 401 `TOKEN_INVALID`; if the refresh also fails, send the
user to sign in. Tabs refreshing at the same moment with the same cookie all get 200 and the same new cookie.

### Customer

```
POST /auth/customer/otp/request   {phone}                        → 202 {message}   (always the same)
POST /auth/customer/otp/verify    {phone, code}                  → 200 {accessToken, expiresIn, customer} + Set-Cookie mcs_crt, mcs_customer
POST /auth/refresh                {subject: "customer"} + mcs_crt → 200 {accessToken, expiresIn}
GET  /customers/me                Bearer                         → 200 profile with addresses
```

`mcs_staff` and `mcs_customer` follow their refresh cookie: set with the same expiry on sign-in, refresh and
password change, cleared on logout, logout-all and a failed refresh. The website's middleware may read them to
decide whether to redirect to sign-in; it still has to refresh to get a session.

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

## Endpoints added in Phase 5

Catalog, menus, content, delivery zones and riders. Public reads take `?locale=bn|en` (default `bn`): each
translatable field comes back as `name` (English falling back to Bangla) next to `nameBn` / `nameEn`.

| Method | Path                     | What                                                                             |
| ------ | ------------------------ | -------------------------------------------------------------------------------- |
| GET    | `/business-profile`      | Business name, address, phones, social links and stats                           |
| GET    | `/cache/versions`        | Current version of each revalidation tag                                         |
| GET    | `/categories`            | Active category tree with product counts (children included in the parent count) |
| GET    | `/delivery-zones`        | Areas we deliver to, with the suggested delivery charge                          |
| GET    | `/gallery/albums`        | Gallery albums with cover and image count                                        |
| GET    | `/gallery/albums/{slug}` | One album with its images                                                        |
| GET    | `/hero-slides`           | Active home page slides in order                                                 |
| GET    | `/pages/{slug}`          | Static page (about, policy, terms); body is Markdown                             |
| GET    | `/products`              | Product listing                                                                  |
| GET    | `/products/{slug}`       | Product with images, variants, dala contents and related items                   |
| GET    | `/program-menus`         | Program menu tiers with items, per-head price and minimum guests                 |
| GET    | `/reviews`               | Approved reviews, newest first, with average, count and 1–5 distribution         |
| POST   | `/reviews`               | Submit a review                                                                  |
| GET    | `/set-menus`             | Set menus with items, per-person price and minimum quantity                      |
| GET    | `/set-menus/{slug}`      | One set menu                                                                     |
| GET    | `/site-settings`         | Settings the website may read (payment numbers, lead time, same-day ordering)    |

| Method | Path                                        | Permission        |
| ------ | ------------------------------------------- | ----------------- |
| GET    | `/admin/business-profile`                   | `settings:manage` |
| PUT    | `/admin/business-profile`                   | `settings:manage` |
| GET    | `/admin/categories`                         | `catalog:write`   |
| POST   | `/admin/categories`                         | `catalog:write`   |
| PATCH  | `/admin/categories/reorder`                 | `catalog:write`   |
| DELETE | `/admin/categories/{id}`                    | `catalog:write`   |
| GET    | `/admin/categories/{id}`                    | `catalog:write`   |
| PATCH  | `/admin/categories/{id}`                    | `catalog:write`   |
| GET    | `/admin/delivery-zones`                     | `zones:write`     |
| POST   | `/admin/delivery-zones`                     | `zones:write`     |
| PATCH  | `/admin/delivery-zones/reorder`             | `zones:write`     |
| DELETE | `/admin/delivery-zones/{id}`                | `zones:write`     |
| PATCH  | `/admin/delivery-zones/{id}`                | `zones:write`     |
| GET    | `/admin/gallery/albums`                     | `content:write`   |
| POST   | `/admin/gallery/albums`                     | `content:write`   |
| PATCH  | `/admin/gallery/albums/reorder`             | `content:write`   |
| DELETE | `/admin/gallery/albums/{id}`                | `content:write`   |
| GET    | `/admin/gallery/albums/{id}`                | `content:write`   |
| PATCH  | `/admin/gallery/albums/{id}`                | `content:write`   |
| POST   | `/admin/gallery/albums/{id}/images`         | `content:write`   |
| PATCH  | `/admin/gallery/albums/{id}/images/reorder` | `content:write`   |
| DELETE | `/admin/gallery/images/{id}`                | `content:write`   |
| PATCH  | `/admin/gallery/images/{id}`                | `content:write`   |
| GET    | `/admin/hero-slides`                        | `content:write`   |
| POST   | `/admin/hero-slides`                        | `content:write`   |
| PATCH  | `/admin/hero-slides/reorder`                | `content:write`   |
| DELETE | `/admin/hero-slides/{id}`                   | `content:write`   |
| PATCH  | `/admin/hero-slides/{id}`                   | `content:write`   |
| PUT    | `/admin/hero-slides/{id}/image`             | `content:write`   |
| GET    | `/admin/pages`                              | `content:write`   |
| PUT    | `/admin/pages/{slug}`                       | `content:write`   |
| GET    | `/admin/products`                           | `catalog:write`   |
| POST   | `/admin/products`                           | `catalog:write`   |
| POST   | `/admin/products/bulk-price/apply`          | `catalog:write`   |
| POST   | `/admin/products/bulk-price/preview`        | `catalog:write`   |
| PATCH  | `/admin/products/reorder`                   | `catalog:write`   |
| DELETE | `/admin/products/{id}`                      | `catalog:write`   |
| GET    | `/admin/products/{id}`                      | `catalog:write`   |
| PATCH  | `/admin/products/{id}`                      | `catalog:write`   |
| POST   | `/admin/products/{id}/duplicate`            | `catalog:write`   |
| POST   | `/admin/products/{id}/images`               | `catalog:write`   |
| PATCH  | `/admin/products/{id}/images/reorder`       | `catalog:write`   |
| DELETE | `/admin/products/{id}/images/{imageId}`     | `catalog:write`   |
| PUT    | `/admin/products/{id}/images/{imageId}`     | `catalog:write`   |
| PATCH  | `/admin/products/{id}/stock-status`         | `catalog:write`   |
| GET    | `/admin/program-menus`                      | `menus:write`     |
| POST   | `/admin/program-menus`                      | `menus:write`     |
| DELETE | `/admin/program-menus/{id}`                 | `menus:write`     |
| GET    | `/admin/program-menus/{id}`                 | `menus:write`     |
| PATCH  | `/admin/program-menus/{id}`                 | `menus:write`     |
| PATCH  | `/admin/program-menus/{id}/items/reorder`   | `menus:write`     |
| GET    | `/admin/reviews`                            | `content:write`   |
| DELETE | `/admin/reviews/{id}`                       | `content:write`   |
| POST   | `/admin/reviews/{id}/approve`               | `content:write`   |
| POST   | `/admin/reviews/{id}/reject`                | `content:write`   |
| GET    | `/admin/riders`                             | `riders:write`    |
| POST   | `/admin/riders`                             | `riders:write`    |
| DELETE | `/admin/riders/{id}`                        | `riders:write`    |
| PATCH  | `/admin/riders/{id}`                        | `riders:write`    |
| GET    | `/admin/set-menus`                          | `menus:write`     |
| POST   | `/admin/set-menus`                          | `menus:write`     |
| PATCH  | `/admin/set-menus/reorder`                  | `menus:write`     |
| DELETE | `/admin/set-menus/{id}`                     | `menus:write`     |
| GET    | `/admin/set-menus/{id}`                     | `menus:write`     |
| PATCH  | `/admin/set-menus/{id}`                     | `menus:write`     |
| PATCH  | `/admin/set-menus/{id}/items/reorder`       | `menus:write`     |
| GET    | `/admin/site-settings`                      | `settings:manage` |
| PUT    | `/admin/site-settings/{key}`                | `settings:manage` |

### Product listing

`GET /products?category=&kind=&persons=&priceMin=&priceMax=&inStock=&isHot=&isFeatured=&q=&sort=&page=&pageSize=`

- `persons` keeps dalas that have that variant (2, 3, 4, 6, 8, 10). `priceMin` / `priceMax` filter on `priceFrom`,
  the lowest live variant price of a dala or the `basePrice` of an item.
- `category` is a slug and includes its sub-categories.
- `sort`: `default` (featured first, then the admin's order), `price_asc` / `price_desc` (on `priceFrom`),
  `newest`, `popular` (most order lines). With `q` and the default sort, results are ordered by relevance
  (trigram similarity on both names). Search considers the 200 best name matches before the other filters
  apply, which is far above the catalogue's size today.
- `pageSize` here is 9, 12, 18 or 24.

### Caching

Public reads send `Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300`, a weak `ETag`
(`If-None-Match` → 304), `Vary: Origin, Accept-Encoding` and `X-Cache-Tags`. Tags: `categories`, `products`,
`product:<slug>`, `menus`, `content`, `settings`. Every admin change bumps the version of the tags it touches;
`GET /cache/versions?tags=products,menus` returns `{"products": 3, "menus": 1}` so the website can revalidate.

### Image uploads

`POST /admin/products/{id}/images`, `PUT /admin/hero-slides/{id}/image` and
`POST /admin/gallery/albums/{id}/images` take `multipart/form-data` with one `file` (jpg, png or webp, at most
5 MB, checked by content) and the text fields shown in Swagger. Stored images come back as

```json
{
  "url": "https://media.mrittikacateringservice.com/products/0193.../0193.../800.webp",
  "width": 1600,
  "height": 1067,
  "variants": [
    { "width": 400, "url": "…/400.webp" },
    { "width": 800, "url": "…/800.webp" },
    { "width": 1600, "url": "…/1600.webp" }
  ]
}
```

`width` / `height` are those of the largest variant. Images are never upscaled: each variant lists its real
width, and a narrow original lists fewer variants (a 1200 px photo gives 400, 800 and 1200). Errors: 400 no file, 413 too large, 422 not a jpg/png/webp, 503 `MEDIA_NOT_CONFIGURED`.

### Reviews

`POST /reviews` always answers 202, also when the honeypot field `website` is filled (nothing is stored then).
Reviews stay hidden until approved. Five submissions per hour per network → 429 with `Retry-After`. HTML is
stripped from the text.

### Settings

`GET /site-settings` returns the public keys only. `PUT /admin/site-settings/{key}` accepts only registered
keys, each with its own type: `payment.bkashNumber`, `payment.nagadNumber` (phone, or `""` while not set),
`order.minLeadHours` (integer), `order.sameDayAllowed` (boolean), `accounts.dailySalesTarget` (money or null,
private).

### Online payment

| Method | Path                       | Auth                                                          |
| ------ | -------------------------- | ------------------------------------------------------------- |
| GET    | `/payments/methods`        | public; whether bKash is on, and whether it is the sandbox    |
| POST   | `/payments/bkash`          | public, 10/min; `{orderNo, phone}` must match, as in tracking |
| GET    | `/payments/bkash/callback` | the browser returning from bKash; redirects to the order page |

`POST /payments/bkash` returns `{redirectUrl}`, or `null` when nothing is due any more. Design: ADR 0012.

### Chat assistant

| Method | Path                   | Auth / permission                          |
| ------ | ---------------------- | ------------------------------------------ |
| GET    | `/chat`                | public; whether the website shows the chat |
| POST   | `/chat`                | public, 10/min and 60/hour per client      |
| GET    | `/admin/chatbot`       | `settings:manage`; keys only as a hint     |
| PUT    | `/admin/chatbot`       | `settings:manage`                          |
| POST   | `/admin/chatbot/check` | `settings:manage`, 10/min                  |

`POST /chat` takes `{message, history, locale}` and returns `{reply, products}`; nothing is stored. In
`PUT /admin/chatbot` a key that is left out stays, `null` removes it, and it must be sent again when its address
changes (422). Design: ADR 0011.

## Endpoints added in Phase 6

Orders, payments, delivery and event bookings. Money rules: business-rules §2; states: §2.3.

| Method       | Path                                                                                      | Auth / permission                                           |
| ------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| POST         | `/checkout/quote`                                                                         | public (customer token optional)                            |
| POST         | `/checkout`                                                                               | public (customer token optional), `Idempotency-Key`, 10/min |
| GET          | `/orders/track?orderNo=&phone=`                                                           | public, 10/min                                              |
| GET          | `/orders/track/invoice.pdf?orderNo=&phone=`                                               | public, 5/min                                               |
| GET          | `/customers/me/orders`, `/customers/me/orders/{orderNo}`                                  | customer                                                    |
| POST         | `/bookings`                                                                               | public, 5/min                                               |
| GET          | `/admin/orders`, `/admin/orders/counts`, `/admin/orders/export.csv`, `/admin/orders/{id}` | `orders:read`                                               |
| GET          | `/admin/orders/{id}/invoice.pdf`, `/admin/orders/{id}/kitchen-ticket.pdf`                 | `orders:read`                                               |
| POST         | `/admin/orders`                                                                           | `orders:write`                                              |
| PUT          | `/admin/orders/{id}/items`                                                                | `orders:write`                                              |
| PATCH        | `/admin/orders/{id}/charges`                                                              | `orders:write`                                              |
| PUT / DELETE | `/admin/orders/{id}/rider`                                                                | `orders:write`                                              |
| POST         | `/admin/orders/{id}/status`, `/admin/orders/{id}/cancel`                                  | `orders:write`                                              |
| GET          | `/admin/orders/{id}/payments`                                                             | `payments:read`                                             |
| POST         | `/admin/orders/{id}/payments`, `/admin/orders/{id}/payments/{paymentId}/refund`           | `payments:write`                                            |
| GET          | `/kitchen/orders` (today), `/kitchen/orders/{id}/ticket.pdf`                              | `orders:read:today`                                         |
| POST         | `/kitchen/orders/{id}/preparing`                                                          | `orders:prepare`                                            |
| GET          | `/rider/deliveries?date=`                                                                 | `deliveries:own` (own rider only)                           |
| POST         | `/rider/deliveries/{id}/delivered`, `/rider/deliveries/{id}/cash`                         | `deliveries:own` (own rider only)                           |
| GET          | `/admin/bookings`, `/admin/bookings/calendar?month=`, `/admin/bookings/{id}`              | `bookings:read`                                             |
| POST         | `/admin/bookings/{id}/quote`, `/confirm`, `/complete`, `/cancel`                          | `bookings:write`                                            |

### Checkout

```
POST /checkout                       Idempotency-Key: <random, 8–100 chars>
{ items: [{ productId, variantId? } | { setMenuId }, quantity], contact: { name, phone }, zoneId,
  address: { line, landmark? }, scheduledAt, notes?, paymentIntent: COD | BKASH | NAGAD, trxId?,
  expectedSubtotal, locale }
→ 201 { orderNo: "MCS-000123", status: "PENDING_CONFIRMATION", subtotal, total, deliveryChargePending: true,
        trackingPath: "/track?orderNo=MCS-000123" }
```

- Every line is priced from the catalog: dala variant price, item `basePrice`, set menu `pricePerPerson × qty`
  (qty ≥ `minQty`). The client never sends prices; `expectedSubtotal` is only compared. A difference →
  409 `PRICE_CHANGED` with `details: { subtotal, items }`.
- Unavailable lines (inactive, out of stock, category hidden, missing dala size, below a set menu minimum) →
  422 `ITEM_UNAVAILABLE` with one `details` entry per line (`path: "items.2"`, `reason`). The same line twice → 400.
- `scheduledAt` ≥ now + `order.minLeadHours` (raised by any product's own `minLeadHours`); not on today's Dhaka
  date unless `order.sameDayAllowed`; at most 180 days ahead. Otherwise 422 `LEAD_TIME` with `details.earliest`.
- `Idempotency-Key`: a retry with the same key and body returns the first answer (200) for 24 hours; the same key with
  another body → 422 `IDEMPOTENCY_MISMATCH`; a retry while the first is running → 409 `IDEMPOTENCY_IN_PROGRESS`
  (`Retry-After: 2`). A rejected attempt frees its key.
- A valid customer token links the order to that account; an invalid one is 401 (the client should refresh,
  not silently become a guest). Without a token the customer is found or created by phone.
- At most 5 orders an hour per contact phone (429 with `Retry-After`).
- `POST /checkout/quote` runs the same pricing (and the lead time when `scheduledAt` is sent) and returns
  `earliestScheduledAt`.

### Order changes

- `PATCH /admin/orders/{id}/charges` `{ deliveryCharge?, discount? }`; the detail shows the zone's
  `suggestedCharge` as a hint. `total = subtotal − discount + deliveryCharge`; the discount may not exceed
  subtotal + delivery charge, and the total may not drop below what was paid (422, refund first). Delivered and
  cancelled orders are closed (409).
- `POST /admin/orders/{id}/status` `{ to, note? }`: CONFIRMED needs the delivery charge (422
  `DELIVERY_CHARGE_REQUIRED`), OUT_FOR_DELIVERY needs a rider (422 `RIDER_REQUIRED`); any other move is 409
  `ILLEGAL_TRANSITION` with `details.allowed`. `POST /admin/orders/{id}/cancel` `{ reason }` works before
  DELIVERED. The kitchen starts preparing through `/kitchen/orders/{id}/preparing`; the assigned rider marks
  delivered through `/rider/deliveries/{id}/delivered`.
- `PUT /admin/orders/{id}/items` replaces the lines while PENDING_CONFIRMATION, re-priced.
- Each change writes `OrderStatusHistory` (status) and `AuditLog`; customers get SMS on CONFIRMED (final
  total), OUT_FOR_DELIVERY and DELIVERED, in the language of the order.

### Payments

`POST /admin/orders/{id}/payments` `{ method: CASH | BKASH | NAGAD | BANK, amount, isAdvance?, trxId?,
receivedAt?, note? }`. Paid may not pass the total (provisional while the charge is pending) → 422
`PAYMENT_EXCEEDS_DUE` with `details.due`. A trxId is unique per method → 409. A refund is
`POST …/payments/{paymentId}/refund` `{ amount, note? }`, at most the payment's `refundable`. Every order
response carries `paid`, `due` and `paymentStatus` (UNPAID, PARTIAL, PAID, REFUNDED).

### Tracking

`GET /orders/track?orderNo=MCS-000123&phone=01712345678&locale=bn` returns status, timeline, lines, subtotal,
delivery charge (or pending), discount, total, paid and due. Both values must match; a wrong phone and an
unknown number give the same 404. After 10 misses for a phone (or 30 from one client) in an hour the answer
is 429. The invoice from this route leaves out the street address and masks the phone.

### Bookings

`POST /bookings` `{ eventType, eventDate, guests, venue, programMenuId?, contact, notes?, locale }` → 202
`{ ref: "B-1A2B3C", status: "REQUESTED", estimate }` (estimate = perHeadPrice × guests). Lead time as for
orders; with a menu, guests ≥ its `minGuests`. Staff then quote (`{ quotedAmount, note? }`), and confirm with
`{ zoneId, advance: { method, amount, trxId?, receivedAt? } }`, which creates the order (one line at the
quoted amount, delivery charge pending) and records the advance in one transaction. Cancelling a confirmed
booking cancels its open order, and cancelling a booking's order cancels the booking. At most 3 requests an
hour per phone.

### Documents

`invoice.pdf` (cash memo, Bangla) and `kitchen-ticket.pdf` (no prices) are rendered by headless Chromium
(ADR 0010). Without a renderer: 503 `PDF_UNAVAILABLE`.

## Endpoints added in Phase 7

Inventory, purchases, expenses and reports, all under `/admin`. Formulas: business-rules §4.

| Method                      | Path                                                                                                                                                                  | Permission                                                  |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| GET                         | `/admin/inventory/items`, `/admin/inventory/items/{id}`, `/admin/inventory/movements?date=&itemId=`, `/admin/inventory/statement?date=`, `/admin/inventory/low-stock` | `inventory:read`                                            |
| POST / PATCH / DELETE       | `/admin/inventory/items`, `/admin/inventory/items/{id}`                                                                                                               | `inventory:write`                                           |
| POST                        | `/admin/inventory/movements` (OPENING, CONSUMPTION, WASTE, ADJUSTMENT)                                                                                                | `stock:consume`; other types or days need `inventory:write` |
| GET / POST / PATCH / DELETE | `/admin/suppliers`, `/admin/suppliers/{id}`, `/admin/suppliers/{id}/ledger`, `/admin/suppliers/{id}/payments[/{paymentId}]`                                           | `purchases:write`                                           |
| GET / POST / PUT / DELETE   | `/admin/purchases`, `/admin/purchases/{id}`                                                                                                                           | `purchases:write`                                           |
| GET / POST / PATCH / DELETE | `/admin/expenses`, `/admin/expenses/categories`, `/admin/expenses/{id}`, `/admin/expenses/recurring[/{id}]`, POST `/admin/expenses/recurring/post?date=`              | `expenses:write`                                            |
| GET / POST / PATCH / DELETE | `/admin/rider-payouts`, `/admin/rider-payouts/{id}`                                                                                                                   | `expenses:write`                                            |
| GET                         | `/admin/reports/cash-book?date=`, `/admin/reports/daily-accounts?month=`, `/admin/reports/stock?date=` (`format=json\|xlsx\|pdf`)                                     | `reports:read`                                              |
| GET                         | `/admin/reports/profit-loss`, `/sales`, `/riders`, `/zones` (`?from=&to=`), `/admin/reports/dashboard`                                                                | `reports:read`                                              |

### Dates and corrections

Money and stock entries (movements, purchases, supplier payments, expenses, recurring postings, rider payouts)
may be dated today or up to 7 days back, and changed or removed while their day is inside that window; older
days are closed (422) so handed-over reports stay as they were. Changes to past days rewrite the stock
snapshots from that day on. Report ranges are at most 366 days.

### Stock

- Movements: OPENING and PURCHASE are positive, CONSUMPTION and WASTE are stored negative (send the amount),
  ADJUSTMENT is signed and needs a `note`. PURCHASE rows come only from purchases. Kitchen staff
  (`stock:consume` without `inventory:write`) record today's consumption and waste only; nobody enters a
  future day.
- Statement for a Dhaka day: opening (all movements before the day, plus that day's OPENING rows), purchase,
  total, consumption, waste, adjustment, closing, and values at the item's unit cost; `lowStock` when closing <
  reorder level. A nightly job (00:05 Dhaka) stores yesterday in `StockDaySnapshot`; `pnpm stock:snapshot --from
--to` backfills.

### Purchases and creditors

`POST /admin/purchases` `{ date?, supplierId?, category, lines: [{ itemId | description, quantity, unitCost }],
paidAmount, note? }`: lineTotal = quantity × unitCost (half up to paisa), total = Σ lines, paidAmount ≤ total.
Item lines create PURCHASE movements. A purchase without a supplier must be paid in full (the rest has to be
owed to someone). Supplier `due` = Σ(total − paidAmount) − Σ payments; the ledger
lists both with the running balance.

### Expenses

Recurring expenses post at 00:10 Dhaka (daily, or monthly on the start date's day, the month's last day when
shorter). Posting a day twice adds nothing; deleting a day's posting skips that day for good. Editing the
posting changes that day only; its date cannot move.

### Reports

- Cash book (§4.1): orders delivered on the day; Cash / bKash / bank / Nagad are all payments of those orders by
  method, advances included, and Advance shows that part; money out: rider payouts (Raidar), purchases paid on
  the spot (Bazar), supplier payments (Creditor), and bKash out (expenses paid by bKash; bKash supplier payments stay under Creditor, so no amount appears
  twice).
  `format=xlsx` gives one tab named like `25.10.26` plus a "Cost details" tab.
- Daily accounts (§4.2): per day sale (delivered totals with delivery charges, shown apart as DC), persons,
  purchases per category, expenses per category, rider payouts, net = sale − purchases − expenses; month totals
  and `metTarget` against `accounts.dailySalesTarget` when it is set.
- P&L, sales by item and category, riders, zones for a range; dashboard: today / 7 / 30 days, due outstanding,
  orders awaiting a delivery charge, low-stock count, a 30-day series.

## Customer wishlist

| Method | Path                                   | Auth / permission |
| ------ | -------------------------------------- | ----------------- |
| GET    | `/customers/me/wishlist?locale=`       | customer          |
| PUT    | `/customers/me/wishlist/{productId}`   | customer          |
| DELETE | `/customers/me/wishlist/{productId}`   | customer          |
| POST   | `/customers/me/wishlist/merge?locale=` | customer          |

The list is catalogue product cards (as in `GET /products`), most recently saved first; hidden or removed products
are left out. `PUT` and `DELETE` are idempotent and answer 204; `PUT` answers 404 for an unknown, hidden or
removed product. After sign-in the website sends the browser's wishlist to `merge` as `{productIds}` (at most
100 uuids); unknown ids are skipped and the merged list comes back.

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

| Code                       | Status | Meaning                                                                                  |
| -------------------------- | -----: | ---------------------------------------------------------------------------------------- |
| `VALIDATION_FAILED`        |    400 | Body, query or path failed validation; `details` lists `{path, message}`                 |
| `BAD_REQUEST`              |    400 | Malformed request (e.g. invalid JSON)                                                    |
| `UNAUTHORIZED`             |    401 | No access token                                                                          |
| `TOKEN_INVALID`            |    401 | Access or refresh token invalid, expired, revoked, of the wrong audience, or outdated    |
| `INVALID_CREDENTIALS`      |    401 | Staff sign-in or current password failed (never says which part)                         |
| `INVALID_OTP`              |    401 | Code wrong, expired, used or unknown                                                     |
| `FORBIDDEN`                |    403 | Signed in, but the role lacks the permission                                             |
| `MUST_CHANGE_PASSWORD`     |    403 | Temporary password still in use                                                          |
| `CSRF_FAILED`              |    403 | Cookie route without `X-Requested-With: mcs` or from an origin not allowed               |
| `NOT_FOUND`                |    404 | Unknown route or record, including records that belong to someone else                   |
| `REQUEST_TIMEOUT`          |    408 | Handler took longer than `REQUEST_TIMEOUT_MS`                                            |
| `CONFLICT`                 |    409 | Unique value taken, or an action not allowed on this record (e.g. deactivating yourself) |
| `LAST_SUPER_ADMIN`         |    409 | The change would leave no active SUPER_ADMIN                                             |
| `PAYLOAD_TOO_LARGE`        |    413 | Body over 1 MB, or an image over 5 MB                                                    |
| `PASSWORD_POLICY`          |    422 | New password rejected; `details` lists the reasons                                       |
| `UNPROCESSABLE`            |    422 | Valid input that the business rules refuse (zone not served, rider link rules)           |
| `TOO_MANY_REQUESTS`        |    429 | Rate limit; may carry `Retry-After`                                                      |
| `TOO_MANY_ATTEMPTS`        |    429 | Sign-in backoff or lock; `Retry-After` and `details.retryAfterSeconds`                   |
| `SERVICE_UNAVAILABLE`      |    503 | Health check failed, or image storage unreachable during an upload                       |
| `MEDIA_NOT_CONFIGURED`     |    503 | Image storage keys are not set (development only; production refuses to boot)            |
| `PRICE_CHANGED`            |    409 | The server subtotal differs from `expectedSubtotal`; `details` has the new prices        |
| `IDEMPOTENCY_IN_PROGRESS`  |    409 | The first request with this Idempotency-Key is still running                             |
| `ILLEGAL_TRANSITION`       |    409 | Order or booking move not in the state machine; `details.allowed`                        |
| `ITEM_UNAVAILABLE`         |    422 | Cart lines that cannot be ordered; one `details` entry per line                          |
| `LEAD_TIME`                |    422 | scheduledAt / eventDate too soon, same-day, or too far ahead; `details.earliest`         |
| `IDEMPOTENCY_MISMATCH`     |    422 | The key was used for a different body                                                    |
| `DELIVERY_CHARGE_REQUIRED` |    422 | Confirming without a delivery charge                                                     |
| `RIDER_REQUIRED`           |    422 | Sending out without a rider                                                              |
| `PAYMENT_EXCEEDS_DUE`      |    422 | The payment is more than is due; `details.due`                                           |
| `PDF_UNAVAILABLE`          |    503 | PDFs switched off or the renderer could not start                                        |
| `INTERNAL_ERROR`           |    500 | Unexpected error; the message is generic outside development                             |
