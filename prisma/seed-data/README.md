# Seed data

| File              | Seeds                                                                                  |
| ----------------- | -------------------------------------------------------------------------------------- |
| `placeholders.ts` | Every placeholder value in one place (below)                                           |
| `catalog.ts`      | 11 categories, 6 dala products × 6 person variants, 23 starter à la carte items        |
| `menus.ts`        | Program menus BASIC / STANDARD / PREMIUM, two set menus                                |
| `delivery.ts`     | 14 Chattogram delivery zones, riders Rocky, Rifat, Ariyan, Irfan (no phone numbers)    |
| `inventory.ts`    | 18 stock sheet items with the owner's unit costs                                       |
| `expenses.ts`     | 8 expense categories, recurring Marketing ৳3,000/day and Daily Cost ৳5,050/day         |
| `content.ts`      | about / policy / terms pages, business profile, site settings, the `orderNo` counter   |
| `demo.ts`         | `pnpm db:seed:demo` only: 14 orders on 2026-10-25, one stock day (never in production) |

The runners are `prisma/seed/reference.ts` (`pnpm db:seed`) and `prisma/seed/demo.ts` (`pnpm db:seed:demo`).
Both create a row only when its natural key (slug, code, tier, phone, order number) is missing, so they can be
rerun safely and never overwrite values edited in the admin. To apply a corrected placeholder to a database that
was already seeded, change it in the admin; changing it here only affects new databases.

The first SUPER_ADMIN comes from `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (12+ characters), hashed with
argon2id. A rerun never resets the password. No real phone number, email or password is committed.

## Values the owner must confirm

Every row below is a placeholder (business-rules.md §5 marks them **OPEN**). Send the real value and it replaces
the placeholder here and in the admin.

| What                                               | Placeholder now                                                                                                                                     | Where                                    |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Price of every dala variant                        | persons × ৳500 (`PLACEHOLDER_PRICE`): ৳1,000 / 1,500 / 2,000 / 3,000 / 4,000 / 5,000 for 2 / 3 / 4 / 6 / 8 / 10 persons, the same for all six dalas | `placeholders.ts`, `catalog.ts`          |
| What each dala contains                            | One line "আইটেমের তালিকা শীঘ্রই যোগ হবে" / "Item list to be confirmed"                                                                              | `PLACEHOLDER_CONTENTS`                   |
| À la carte item list                               | 23 dishes (2–4 per category) named after the stock sheet ingredients and the website categories                                                     | `catalog.ts`                             |
| À la carte prices                                  | ৳500 each                                                                                                                                           | `PLACEHOLDER_PRICE`                      |
| Program menu per-head price                        | ৳500 for all three tiers                                                                                                                            | `PLACEHOLDER_PRICE`                      |
| Program menu minimum guests                        | 50 for all three tiers                                                                                                                              | `PLACEHOLDER_MIN_GUESTS`                 |
| Program menu items                                 | One placeholder line per tier                                                                                                                       | `PLACEHOLDER_CONTENTS`                   |
| Set menu list and names                            | "সেট ম্যানু ১", "সেট ম্যানু ২"                                                                                                                      | `menus.ts`                               |
| Set menu price and pricing basis                   | ৳500 per person (per person vs per set is still open)                                                                                               | `PLACEHOLDER_PRICE`                      |
| Set menu minimum quantity                          | 10                                                                                                                                                  | `PLACEHOLDER_SET_MIN_QTY`                |
| Set menu items                                     | One placeholder line per menu                                                                                                                       | `PLACEHOLDER_CONTENTS`                   |
| Suggested delivery charge per zone                 | ৳150 for every zone (cash book range ৳100–350)                                                                                                      | `PLACEHOLDER_DELIVERY_CHARGE`            |
| Delivery zone Bangla spellings                     | As in `delivery.ts`                                                                                                                                 | `delivery.ts`                            |
| Rider phone numbers                                | None                                                                                                                                                | added in the admin                       |
| Inventory units                                    | KG for rice, fish by weight, beef, kolija, vuri, shutki; PCS for roast pieces, durus, duck, prawn, pampit                                           | `inventory.ts`                           |
| Inventory Bangla names                             | As in `inventory.ts` (e.g. "ওরস বিফ" for Orosh Beef)                                                                                                | `inventory.ts`                           |
| Duck's purchase category                           | CHICKEN (there is no poultry/duck column in Daily Accounts)                                                                                         | `inventory.ts`                           |
| Recurring expenses start date                      | 2026-10-01                                                                                                                                          | `RECURRING_START_DATE`                   |
| Minimum order lead time                            | 24 hours                                                                                                                                            | site setting `order.minLeadHours`        |
| Same-day orders                                    | Not allowed                                                                                                                                         | site setting `order.sameDayAllowed`      |
| Daily sales target (heatmap)                       | Not set                                                                                                                                             | site setting `accounts.dailySalesTarget` |
| bKash and Nagad merchant numbers                   | Empty                                                                                                                                               | site settings `payment.*Number`          |
| Business phones, WhatsApp, email, map              | Empty                                                                                                                                               | BusinessProfile                          |
| Business address                                   | "চট্টগ্রাম" / "Chattogram" only                                                                                                                     | BusinessProfile                          |
| Tagline, owner name and photo, social links, stats | Empty                                                                                                                                               | BusinessProfile                          |
| About, policy and terms page text                  | "এই পাতার লেখা শীঘ্রই যোগ হবে।"                                                                                                                     | `PLACEHOLDER_PAGE_BODY`                  |

## Demo data

`pnpm db:seed:demo` refuses to run with `NODE_ENV=production`. It adds 14 delivered dala orders on 2026-10-25
with fake customers (01700000001 … 01700000014), zones, riders, delivery charges ৳100–350, and cash / bKash /
Nagad / bank payments including five advances. Its totals with the placeholder prices: cash ৳24,230, bKash
৳7,990, Nagad ৳6,350, bank ৳2,000 (sales ৳40,570 including ৳2,570 delivery charges). The stock day uses the
stock sheet's opening quantities (Chicken Roast 13 pcs, Chini Gura 11.7 kg) and the sample row 13 + 160 − 63 =
110 pcs, value ৳4,675.00. The demo also posts the two recurring expenses for that day.
