# Mrittika Catering Service — 15-Phase Build Plan

> Source of truth. Update when a decision changes; record why in docs/adr/.

Oct 27, 2026 · @Mohammad Sayem

## 1. Overview

**Goal:** mrittikacateringservice.com — একটা bilingual (বাংলা + English) catering ordering website + full admin ERP, যেটা আপনার বর্তমান Excel workflow (Daily Cash Book, Daily Accounts, Stock sheet) পুরোটা replace করবে। Build হবে 15 phase-এ, প্রতিটা phase Claude Code দিয়ে plan → implement → test → review → commit।

### Demo site (mintubaburchi.com) থেকে যা নিচ্ছি — functionality only, design নয়

| Area | Demo-তে যা আছে | Mrittika-তে যা হবে |
| --- | --- | --- |
| Header | Logo, product search, "For Order" phone, "Chittagong City Home Delivery", account, wishlist, cart total | Same + language switch (বাং / EN), sticky compact header on scroll |
| Category drawer | Ramadan Special, চিকেন / বিফ / মাটন / ফিশ আইটেম, ভাত-বিরিয়ানি-পোলাও, ভর্তা ও ভাজি, ডেজার্ট, পানীয় | Admin-managed categories + ডালা, প্রোগ্রাম ম্যানু, সেট ম্যানু |
| Home | Hero slider, Basic / Standard / Premium / Policy buttons, food-wise category carousel, seasonal section | Hero, ডালা package strip (২–১০ জন), program & set menu teaser, featured items, why-us, reviews, CTA |
| Shop / category | Category icon strip, price filter, show 9/12/18/24, grid/list toggle, sorting, In stock / Out of stock, HOT badge, Add to Cart + Buy Now | Same, plus **person-size selector** on every ডালা card |
| Business Card | Chef profile, stats (years, customers, hygienic), Call / WhatsApp, Location / Email / Booking cards, why-choose-us, contact, social | Same structure, Mrittika brand + vCard download + QR |
| About Us | Profile, event coverage, food quality, custom menu, service commitment, menu highlights, Google Map, quick order | Same, fully admin-editable |
| Reviews / Gallery | Reviews page empty in demo | Working review submission + admin moderation; gallery with albums |
| Cart / Wishlist | Slide-in cart drawer, wishlist page, floating WhatsApp / Facebook | Same + order tracking |

### Mrittika business rules (আপনার message থেকে)

- **ডালা / plate packages:** ২, ৩, ৪, ৬, ৮, ১০ জনের। একটা ডালা product (যেমন Beef Shahi Dala) = একাধিক **variant**, প্রতিটা person-size-এর আলাদা price।
- **প্রোগ্রাম ম্যানু:** বিয়ে, আকিকা, মিলাদ, corporate event — per-head price × guest count; customer quote/booking request পাঠাবে, admin confirm করবে।
- **সেট ম্যানু:** fixed item list, per-person বা per-set price, minimum quantity।
- **Delivery charge অর্ডারের পরে যোগ হবে:** checkout-এ subtotal দেখাবে + লেখা থাকবে "ডেলিভারি চার্জ পরে যোগ হবে"। Admin area দেখে DC set করলে order total update হবে, customer SMS/WhatsApp-এ final amount পাবে।
- **Bilingual:** পুরো UI English ও বাংলা দুটোতেই। Food name বাংলায় লেখা থাকবে — admin প্রতিটা item-এর nameBn (required) ও nameEn (optional) set করবে।

## 2. Excel sheet analysis → system features

তিনটা sheet মিলে আপনার পুরো operation চলে: order + collection (Cash Book), দিনের হিসাব (Daily Accounts), আর বাজার/stock (Stock sheet)। Admin dashboard এই তিনটাকে automatic করবে, আর Excel export একই layout-এ দেবে যাতে পুরনো habit না ভাঙে।

### 2.1 Daily Cash Book (প্রতিদিন একটা tab: 17.10.26, 18.10.26 …)

| Excel column | মানে | System-এ কোথায় যাবে |
| --- | --- | --- |
| Raider Name (Rocky, Rifat, Ariyan, Irfan) | Delivery rider | `Rider` table, order-এ assign |
| Status (Received dropdown) | Delivery / payment status | `Order.status` + `paymentStatus` |
| Location / Area (Kotowali, Pahartoli, Halishahar, Baizid …) | Delivery এলাকা | `DeliveryZone` (suggested DC সহ) |
| Phone No | Customer phone | `Customer.phone` (unique, BD format validation) |
| Cm No (1468, 12731 …) | Cash memo / order no | `Order.orderNo` — auto-generated, sequence |
| Food Details (Beef Shahi Dala, Khandani Dala, Orosh Biriyani, Combo …) | কী order হয়েছে | `OrderItem` (product + variant snapshot) |
| Person (2, 4, 9, 45 …) | কত জনের | `OrderItem.persons` → order total persons |
| Receive: Cash / bKash / bank / Nogod | Payment method split | `Payment` rows (একটা order-এ multiple payment) |
| Advance | আগাম টাকা | `Payment.isAdvance = true` |
| DC (100–350) | Delivery charge | `Order.deliveryCharge` — admin পরে set করে |
| Cost Details + Payment: Raidar / Bazar / Creditor / Bkash | দিনের খরচ: rider pay, বাজার, creditor শোধ | `Expense`, `RiderPayout`, `SupplierPayment` |

লক্ষ্য করার মতো: কিছু row-তে bKash = 0 আর কিছুতে advance আলাদা লেখা — মানে partial payment আর due ট্র্যাক করা দরকার। System প্রতিটা order-এর **due = total − sum(payments)** নিজে হিসাব করবে।

### 2.2 Daily Accounts (মাসের sheet, প্রতিদিন একটা row)

| Group | Columns | System logic |
| --- | --- | --- |
| Sale | Date, Sale, Person | Delivered order থেকে auto: দিনের sales total ও persons served |
| Purchase | Grocery, Chicken, Beef, Vuri, Kolija, Kachchi, Leg Roast, Mutton, Fish, Shutki, Vegetable, Egg, Doi, Dala, Packaging | `Purchase` entry, প্রতিটা `PurchaseCategory`-তে |
| Expense | Marketing (৩০০০/দিন), Daily Cost (৫০৫০/দিন), Gas, Transport, Snacks, Utilities | `Expense` + **recurring expense** (Marketing, Daily Cost auto-post প্রতিদিন) |
| Result | (sheet-এ নেই) | Net = Sales − Purchases − Expenses; দিন/মাস ভিত্তিক P&L chart |

Sheet-এ red/green দিয়ে ভালো-খারাপ দিন বোঝানো আছে — dashboard-এ এটা হবে daily sales target-এর against-এ colour-coded calendar heatmap। আর "01.10.26" sheet-এ "08.09.26" এর মতো date typo আছে — system-এ date picker থাকায় এই error আর হবে না।

### 2.3 Stock sheet (Items Name, MRP, Opening, Today Purchase, Total, Consumption, Closing)

- Items: Chini Gura, Atop, Katari, Bashmoti, Chicken Roast, Sonali, Durus, Duck, Shutki, Prawn, Pampit, Rui, Koral, Orosh Beef, Mazban Beef, Koliza, Vuri …
- Formula (sheet verified, যেমন Chicken Roast: 13 + 160 − 63 = 110 pcs, 110 × 42.5 = ৳4,675):

```latex
\text{Closing}_{qty} = \text{Opening}_{qty} + \text{Purchase}_{qty} - \text{Consumption}_{qty}, \quad \text{Value} = qty \times \text{unit cost}
```

- System: `InventoryItem` (nameBn, nameEn, unit kg/pcs, unitCost) + `StockMovement` (OPENING / PURCHASE / CONSUMPTION / WASTE / ADJUSTMENT)। Daily Stock Statement report Excel-এর মতো একই কলামে generate হবে; আগের দিনের closing = পরের দিনের opening, automatically।
- Low-stock alert: item-এর reorder level-এর নিচে গেলে dashboard-এ warning।

## 3. Tech stack & tools

Phase 1-এ প্রতিটা package-এর latest stable version check করে `docs/adr/0001-stack.md`-এ lock করা হবে — নিচের list হলো decision, version নয়।

### 3.1 Frontend (`Mrittika_frontend/` repo)

| Concern | Choice | কেন |
| --- | --- | --- |
| Framework | Next.js (App Router, TypeScript strict, RSC) | SEO-friendly menu pages, server-side data fetch |
| Styling | Tailwind CSS v4 + CSS variables (design tokens) | Brand token একবার define, সব জায়গায় use |
| Primitives | shadcn/ui (Radix based) — restyled | Accessible dialog, drawer, select; নিজের code হিসেবে repo-তে থাকে |
| Motion | `framer-motion` (motion) | Page transition, cart fly-in, hero reveal — subtle, `prefers-reduced-motion` respect |
| Component inspiration | 21st.dev, kokonutui.com | Ready component নিয়ে brand token দিয়ে restyle — copy-paste look নয় |
| Design intelligence | `ui-ux-pro-max-skill` (Claude Code skill) | Palette, typography, UX rule check করার জন্য `ui-designer` agent use করবে |
| i18n | `next-intl`, route `/bn/...` ও `/en/...`, default `bn` | Static text JSON-এ; food name DB থেকে (nameBn / nameEn) |
| Data | TanStack Query + typed API client (`openapi-typescript` + `openapi-fetch`) | Backend-এর Swagger থেকে auto types — দুই repo sync থাকে |
| Forms | react-hook-form + zod | Checkout, admin forms, BD phone validation |
| State | Zustand (cart, wishlist — localStorage persist) | Lightweight |
| Admin tables / charts | TanStack Table, Recharts | Sort, filter, export; sales/P&L chart |
| Icons | Phosphor Icons (duotone) | Lucide-এর "AI template" look এড়াতে |
| Testing | Vitest + Testing Library, Playwright (e2e), axe (a11y) |  |

### 3.2 Backend (`Mrittika_backend/` repo)

> Phase 2 revision: tests run on Vitest and validation uses Nest 12's built-in Zod (Standard Schema) support instead of nestjs-zod. See docs/adr/0001-stack.md, "Phase 2 revisions".

| Concern | Choice | কেন |
| --- | --- | --- |
| Framework | NestJS (TypeScript strict), modular | Module per domain: catalog, orders, accounts, inventory |
| DB / ORM | PostgreSQL 16 + Prisma | Migration, type-safe query, `Decimal` for money |
| Validation | `nestjs-zod` বা class-validator DTO | Swagger-এ auto schema |
| Auth | JWT access (15 min) + refresh (httpOnly cookie, rotation), argon2 | Admin roles + customer OTP login |
| RBAC | Custom `@Roles()` guard: SUPER\_ADMIN, MANAGER, ACCOUNTANT, KITCHEN, RIDER | Accountant শুধু হিসাব দেখবে, rider শুধু নিজের delivery |
| Docs | `@nestjs/swagger` → `/api/docs` + `openapi.json` export | Frontend type generation এখান থেকে |
| Media | Cloudinary (signed upload) | Food photo auto resize / WebP |
| Jobs | BullMQ + Redis | SMS/WhatsApp notification, daily recurring expense, nightly backup |
| Notifications | BD SMS gateway (provider পরে ঠিক হবে) + WhatsApp click-to-chat link + email (Resend/SMTP) |  |
| Reports | `exceljs` (Excel export, আপনার sheet layout), `pdfkit` (invoice / cash memo) |  |
| Security | Helmet, CORS allowlist, `@nestjs/throttler`, audit log |  |
| Logging | Pino (`nestjs-pino`), request id |  |
| Testing | Jest (unit), Supertest + Testcontainers Postgres (e2e) |  |

### 3.3 Dev tooling (দুই repo-তে)

- pnpm, Node LTS (`.nvmrc`), ESLint flat config, Prettier, Husky + lint-staged, commitlint (Conventional Commits)
- GitHub Actions (আলাদা প্রতিটা repo-তে), Dependabot, CodeQL
- Docker + docker-compose (backend: postgres + redis + api; frontend: Dockerfile standalone output)
- Claude Code: `CLAUDE.md`, `.claude/agents/`, `.claude/commands/`, `ui-ux-pro-max` skill, Playwright MCP (UI নিজে browser-এ দেখে verify করার জন্য)

## 4. Repository layout

`/storage/Mrittika`-তে শুধু দুটো folder থাকবে — `Mrittika_frontend/` ও `Mrittika_backend/`, প্রতিটা নিজস্ব git repo। Root-এ কোনো file রাখা হবে না; সব config, Claude instruction আর docs নিজ নিজ repo-র ভেতরে।

```text
/storage/Mrittika
├── Mrittika_backend/             # github.com/muhammadMilon/Mrittika-Backend
│   ├── CLAUDE.md                 # backend rules for Claude Code
│   ├── .claude/agents/           # nest-architect, api-tester, security-reviewer, docs-writer, code-reviewer
│   ├── .claude/commands/         # /phase, /review, /ship
│   ├── .github/workflows/        # ci.yml, codeql.yml, release.yml
│   ├── docs/                     # PROJECT_PLAN.md, PROGRESS.md, phases/, adr/, api/, business-rules.md
│   ├── prisma/                   # schema.prisma, migrations/, seed.ts, seed-data/
│   ├── src/
│   │   ├── common/               # guards, interceptors, filters, decorators, pagination
│   │   ├── config/
│   │   ├── prisma/
│   │   └── modules/              # auth, users, customers, catalog, menus, media, content,
│   │                             # orders, payments, delivery, bookings, notifications,
│   │                             # inventory, purchases, expenses, accounts, reports, audit
│   ├── test/                     # e2e (supertest + testcontainers)
│   ├── docker-compose.yml        # postgres, redis, api
│   └── Dockerfile
└── Mrittika_frontend/            # github.com/muhammadMilon/Mrittika-Frontend
    ├── CLAUDE.md
    ├── .claude/agents/           # ui-designer, nextjs-builder, i18n-checker, a11y-perf-auditor, e2e-tester, code-reviewer
    ├── .claude/skills/ui-ux-pro-max/
    ├── .github/workflows/        # ci.yml, e2e.yml, lighthouse.yml
    ├── docs/                     # DESIGN_SYSTEM.md, PROGRESS.md, phases/, adr/
    ├── messages/                 # bn.json, en.json
    ├── src/
    │   ├── app/[locale]/(site)/  # home, shop, menu, dala, program-menu, set-menu, business-card,
    │   │                         # about, gallery, reviews, policy, cart, checkout, track, account
    │   ├── app/[locale]/admin/   # dashboard, orders, catalog, menus, bookings, customers, riders,
    │   │                         # cash-book, accounts, inventory, purchases, expenses, reports,
    │   │                         # content, settings, staff, audit
    │   ├── components/ui/        # restyled primitives
    │   ├── components/site/      # header, footer, product-card, dala-card …
    │   ├── components/admin/
    │   ├── lib/api/              # generated schema.d.ts + client
    │   ├── lib/i18n/, lib/format/   # ৳ currency, বাংলা digits, dates
    │   └── styles/tokens.css
    ├── tests/ (unit) , e2e/ (playwright)
    └── Dockerfile
```

**Cross-repo contract:** backend CI প্রতিটা merge-এ `openapi.json` artifact publish করে (ও `docs/api/openapi.json`-এ commit করে)। Frontend-এ `pnpm api:sync` script সেটা থেকে `src/lib/api/schema.d.ts` generate করে — তাই দুই repo আলাদা হলেও type mismatch হবে না।

**Claude Code কোথা থেকে চালাবেন:** backend phase-এ `cd Mrittika_backend && claude`, frontend phase-এ `cd Mrittika_frontend && claude`। দুই দিক ছোঁয় এমন phase-এ (যেমন checkout) `cd Mrittika_frontend && claude --add-dir ../Mrittika_backend` — এতে root clean থাকে আর প্রতিটা repo-র নিজের `CLAUDE.md` ও agents load হয়।

## 5. Data model (Prisma)

সব টাকার field `Decimal(12,2)`, সব translatable field দুটো column (`nameBn` required, `nameEn` optional — না থাকলে English page-এও বাংলা নাম দেখাবে)। Soft delete (`deletedAt`) ও `createdAt/updatedAt` সব business table-এ।

| Domain | Models | Key fields / rules |
| --- | --- | --- |
| Identity | `User`, `RefreshToken`, `Customer`, `CustomerAddress`, `OtpCode` | User.role enum; Customer.phone unique (01XXXXXXXXX); guest checkout creates Customer by phone |
| Catalog | `Category`, `Product`, `ProductVariant`, `ProductImage`, `DalaComponent` | Category.type: DALA, A\_LA\_CARTE, SEASONAL; Product.kind: DALA, ITEM, COMBO; Variant.persons (2,3,4,6,8,10) + price + sku; stockStatus, isHot, isFeatured, sortOrder |
| Menus | `ProgramMenu`, `ProgramMenuItem`, `SetMenu`, `SetMenuItem` | ProgramMenu.tier (BASIC, STANDARD, PREMIUM), perHeadPrice, minGuests; SetMenu.pricePerPerson, minQty |
| Orders | `Order`, `OrderItem`, `OrderStatusHistory`, `Payment` | orderNo sequence (MCS-000001); subtotal, deliveryCharge (null until set), discount, total, paidAmount, due; scheduledAt; source WEB/PHONE/WHATSAPP/ADMIN |
| Delivery | `DeliveryZone`, `Rider`, `RiderPayout` | Zone.suggestedCharge (admin hint); Order.riderId; payout per delivery |
| Events | `EventBooking` | eventType, eventDate, guests, venue, programMenuId, quotedAmount, advance, status (REQUESTED → QUOTED → CONFIRMED → COMPLETED / CANCELLED) |
| Inventory | `InventoryItem`, `StockMovement`, `StockDaySnapshot` | unit, unitCost, reorderLevel; movement type OPENING/PURCHASE/CONSUMPTION/WASTE/ADJUSTMENT; nightly snapshot = Excel-এর মতো opening/closing |
| Purchases | `Supplier`, `Purchase`, `PurchaseLine`, `SupplierPayment` | Purchase.category (GROCERY, CHICKEN, BEEF, VURI, KOLIJA, KACHCHI, LEG\_ROAST, MUTTON, FISH, SHUTKI, VEGETABLE, EGG, DOI, DALA, PACKAGING); due = total − paid (Creditor column) |
| Expenses | `ExpenseCategory`, `Expense`, `RecurringExpense` | Marketing ৩০০০ ও Daily Cost ৫০৫০ recurring; Gas, Transport, Snacks, Utilities manual |
| Content | `HeroSlide`, `GalleryAlbum`, `GalleryImage`, `Review`, `Page`, `SiteSetting`, `BusinessProfile` | Review.approved; Page (about, policy, terms) bn/en rich text; SiteSetting key-value (phones, WhatsApp, address, map, social, stats) |
| System | `AuditLog`, `Notification`, `Counter` | কে কখন কী বদলেছে (price, DC, payment); Counter for orderNo |

**Derived reports (DB view বা service, table নয়):** Daily Cash Book, Daily Accounts (monthly), Daily Stock Statement, P&L, Rider summary, Creditor ledger, Top items।

**Seed data (Phase 3):** আপনার screenshot থেকে categories, ডালা products (Beef Shahi Dala, Mutton Shahi Dala, Khandani Dala, Double Khandani Dala, Majbani Polaw Dala, Othity Appayan Dala) ২–১০ জনের variant সহ (price placeholder — আপনি পরে দেবেন), zones (Kotowali, Pahartoli, Akhtaruzzaman, Baizid, Rawzan, DC Road, Halishahar, Chowkbazar, Eidgah, Hathazari, Doniwlpara, Rahmatganj, Lalkhan Bazar), riders, inventory items + unit cost (Stock sheet), purchase ও expense categories।

Order-এর delivery charge flow নিচের diagram-এ।

_The order lifecycle diagram from the original plan was not exported. The states and allowed transitions are written out in `docs/business-rules.md`, section "Order state machine"._

Customer checkout-এ শুধু subtotal দেয়; admin DC set না করা পর্যন্ত order confirm হয় না, আর delivered হলে order নিজে থেকেই সেদিনের Cash Book-এ ওঠে।

## 6. Design system — "মৃত্তিকা" (earth, clay, banana leaf)

Brand idea: মৃত্তিকা মানে মাটি — মাটির হাঁড়ি, কলাপাতা, হলুদ-মশলার উষ্ণতা। Demo-র লাল-সবুজ WooCommerce look নয়; বরং একটা warm, photography-led, editorial catering brand।

### 6.1 Colour tokens (`styles/tokens.css`)

| Token | Hex (starting point) | Use |
| --- | --- | --- |
| `--clay-600` (primary) | #A9502A | Primary button, active nav, price |
| `--clay-50` | #FBF1EA | Section tint |
| `--earth-900` | #2E211A | Heading text, footer bg |
| `--turmeric-500` | #D99A2B | Accent, HOT badge, stars |
| `--leaf-700` | #355E34 | Success, In stock, WhatsApp-adjacent CTA |
| `--rice-50` | #FBF7F0 | Page background (pure white নয়) |
| `--stone-500` | #8A7F76 | Muted text, borders |

Admin dashboard: একই token, কিন্তু neutral surface বেশি (rice/stone), clay শুধু primary action-এ — data পড়তে চোখে চাপ কম।

### 6.2 Typography (সব Google Fonts, `next/font` দিয়ে self-host)

| Role | English | বাংলা |
| --- | --- | --- |
| Display (hero, section title) | Fraunces (soft serif, optical size) | Tiro Bangla |
| UI / body | Manrope | Anek Bangla (variable) |
| Numbers in admin | Manrope tabular-nums | বাংলা digit optional toggle |

Locale অনুযায়ী `font-family` stack বদলাবে; বাংলা text-এ line-height 1.7, English-এ 1.55। Phase 8-এ `ui-designer` agent `ui-ux-pro-max` skill দিয়ে pairing ও contrast (WCAG AA) verify করবে।

### 6.3 "AI-generated দেখাবে না" — hard rules (CLAUDE.md-তে যাবে)

- Purple/blue gradient, glassmorphism card, centered-everything hero, emoji icon — নিষেধ।
- একই 3-column feature card grid বারবার নয়; section অনুযায়ী layout বদলাবে (asymmetric hero, menu as printed-menu list, ডালা as tray illustration)।
- Real food photography প্রাধান্য পাবে; stock illustration নয়। Subtle paper-grain texture ও হাতে আঁকা আলপনা-style divider (custom SVG)।
- Copy মানুষের মতো: "আজকের ডালা", "৪ জনের জন্য যথেষ্ট" — generic "Elevate your dining experience" নয়।
- Motion কম ও অর্থপূর্ণ: section reveal 200–300ms, cart-এ item fly-in, hover-এ photo slight zoom। Bouncy spring, infinite floating blob নয়।
- Code-এ: comment শুধু "why" এর জন্য, কোনো boilerplate comment বা TODO-spam নয়; meaningful naming; ছোট focused component।
- 21st.dev / kokonutui থেকে নেওয়া component সবসময় token দিয়ে restyle হবে, original demo copy/colour রাখা যাবে না।

### 6.4 Key components

Header (search + phone + delivery area + lang switch), CategoryDrawer, HeroSlider, DalaSizePicker (২·৩·৪·৬·৮·১০ segmented control, price animate), ProductCard (grid/list), MenuSheet (program/set menu as printed menu), CartDrawer, CheckoutStepper, OrderTimeline, ReviewCard, BusinessCard, FloatingContact (WhatsApp/Call), Admin: DataTable, KPI card, ChartCard, StatusPill, MoneyInput (৳), DateRangePicker, ExportButton।

## 7. Claude Code setup — CLAUDE.md, agents, phase workflow

প্রতিটা phase একই loop-এ চলবে, যাতে 15 phase জুড়ে quality একরকম থাকে আর Claude আগের context হারায় না।

### 7.1 Per-phase loop

1. **Plan** — Plan Mode-এ (`Shift+Tab` দুবার) phase prompt paste করুন। Claude `docs/phases/phase-XX.md` লিখবে: scope, files, API, test list, risk। আপনি review করে approve করবেন।
2. **Implement** — Claude নিজে বা subagent-কে কাজ ভাগ করে দেবে (যেমন `nest-architect` schema, `api-tester` test)।
3. **Verify** — `pnpm lint && pnpm typecheck && pnpm test` (frontend-এ + `pnpm e2e`), UI phase-এ Playwright MCP দিয়ে screenshot নিয়ে নিজে দেখবে।
4. **Review** — fresh `code-reviewer` agent (যে code লেখেনি) diff review করবে; findings fix।
5. **Ship** — feature branch → Conventional Commit → push → PR → CI green → merge। `docs/PROGRESS.md` ও `CHANGELOG.md` update।
6. **Handoff** — phase শেষে `/compact` বা নতুন session; পরের phase শুরু হবে `PROGRESS.md` পড়ে।

### 7.2 CLAUDE.md (প্রতিটা repo-তে, Phase 1-এ তৈরি)

```markdown
# Mrittika Catering Service — <frontend|backend>

## Product
Bilingual (bn default, en) catering ordering site + admin ERP for mrittikacateringservice.com, Chattogram.
Dala packages for 2/3/4/6/8/10 persons (variants), Program Menu (per-head, event booking), Set Menu.
Delivery charge is NOT charged at checkout — admin sets it after the order; customer is notified.
Admin replaces the owner's Excel: Daily Cash Book, Daily Accounts, Stock statement. See docs/business-rules.md.

## Stack
<stack from plan section 3> — never add a dependency without noting it in docs/adr/.

## Rules
- TypeScript strict, no `any`, no unused exports. Money = Decimal (backend) / integer paisa in UI math.
- All user-facing strings via i18n (messages/bn.json + en.json, keys in sync). Food names come from DB nameBn/nameEn.
- Design: follow docs/DESIGN_SYSTEM.md tokens + the "not AI-looking" rules. No purple gradients, no emoji icons,
  no glassmorphism, no generic marketing copy. Restyle any 21st.dev / kokonutui component to tokens.
- Comments only explain why. No placeholder TODOs left behind. Small, named components and services.
- Every feature ships with tests. Every endpoint documented in Swagger. Every admin action writes AuditLog.
- Before finishing: lint, typecheck, test, build must pass. Update docs/PROGRESS.md.

## Commands
pnpm dev | lint | typecheck | test | test:e2e | build | (backend) db:migrate | db:seed | openapi:export
(frontend) api:sync | e2e
```

### 7.3 Subagents (`.claude/agents/*.md`)

| Agent | Repo | Job | Tools |
| --- | --- | --- | --- |
| `nest-architect` | backend | Module design, Prisma schema, migrations, service layer | all |
| `api-tester` | backend | Jest unit + Supertest/Testcontainers e2e, coverage ≥ 80% on services | all |
| `security-reviewer` | backend | Auth, RBAC, input validation, rate limit, OWASP check (read-only) | Read, Grep, Bash |
| `docs-writer` | both | README, ADR, API docs, business-rules.md, CHANGELOG | Read, Write, Edit |
| `ui-designer` | frontend | Applies DESIGN\_SYSTEM + ui-ux-pro-max skill; picks/restyles 21st.dev & kokonutui parts | all |
| `nextjs-builder` | frontend | Pages, RSC data fetch, forms, state, API client | all |
| `i18n-checker` | frontend | bn/en key parity, missing translations, Bangla number/date format | Read, Grep, Bash |
| `a11y-perf-auditor` | frontend | axe, Lighthouse, image sizes, CLS, keyboard nav | Read, Bash |
| `e2e-tester` | frontend | Playwright flows (order, checkout, admin) | all |
| `code-reviewer` | both | Fresh-eyes diff review; must not have written the code (read-only) | Read, Grep, Bash |

Agent file-এর shape (উদাহরণ):

```markdown
---
name: code-reviewer
description: Use after any phase's implementation to review the diff with fresh eyes before commit.
tools: Read, Grep, Glob, Bash
---
You review `git diff main...HEAD` for this repo. Check: correctness vs docs/phases/phase-XX.md,
business rules in docs/business-rules.md, security, tests present, i18n keys, design-system tokens,
and anything that looks templated or AI-generated (generic copy, boilerplate comments, gradient blobs).
Return a numbered list: severity (blocker/major/minor), file:line, fix. Do not edit files.
```

### 7.4 Custom slash commands (`.claude/commands/`)

- `/phase NN` — reads `docs/PROJECT_PLAN.md` phase NN + `PROGRESS.md`, enters plan, writes `docs/phases/phase-NN.md`।
- `/review` — runs lint/typecheck/test, then calls `code-reviewer`।
- `/ship` — branch, commit (Conventional), push, `gh pr create`, wait for CI।

### 7.5 External tools setup (Phase 1 / 8)

- **ui-ux-pro-max-skill:** repo README অনুযায়ী `Mrittika_frontend/.claude/skills/`-এ install; `ui-designer` agent-এর prompt-এ বলা থাকবে প্রতিটা নতুন screen-এর আগে skill থেকে palette/typography/UX checklist নিতে।
- **21st.dev:** component browse করে `npx shadcn add <21st url>` দিয়ে আনা; চাইলে 21st Magic MCP add করা যায়।
- **kokonutui:** shadcn registry থেকে install (`npx shadcn add` + kokonutui URL); যেমন animated tabs, bento grid, action search bar।
- **Playwright MCP:** `claude mcp add playwright …` — UI phase-এ Claude নিজে page খুলে screenshot দেখে fix করবে।
- **GitHub CLI (`gh`):** PR তৈরি ও CI status দেখার জন্য।

## 8. The 15 phases

Backend আগে (Phase 1–7), তারপর frontend (8–14), শেষে hardening ও deploy (15)। প্রতিটা prompt English-এ — Claude Code-এ সরাসরি paste করবেন, Plan Mode-এ। প্রতিটা phase শেষে "Done when" list পূরণ না হলে পরের phase-এ যাবেন না।

| # | Phase | Repo | Main agents |
| --- | --- | --- | --- |
| 1 | Bootstrap, docs, Claude setup | both | docs-writer |
| 2 | Backend foundation | backend | nest-architect |
| 3 | Database schema & seed | backend | nest-architect, api-tester |
| 4 | Auth, RBAC, users, customers | backend | nest-architect, security-reviewer |
| 5 | Catalog, menus, content, media API | backend | nest-architect, api-tester |
| 6 | Orders, payments, delivery, bookings API | backend | nest-architect, api-tester, security-reviewer |
| 7 | Inventory, purchases, expenses, reports API | backend | nest-architect, api-tester |
| 8 | Frontend foundation & design system | frontend | ui-designer, nextjs-builder, i18n-checker |
| 9 | Public pages | frontend | ui-designer, nextjs-builder |
| 10 | Shop, ডালা, program & set menu | frontend | nextjs-builder, ui-designer |
| 11 | Cart, checkout, tracking, account | frontend (+backend) | nextjs-builder, e2e-tester |
| 12 | Admin I: shell, dashboard, catalog, content | frontend | ui-designer, nextjs-builder |
| 13 | Admin II: orders, bookings, riders, customers | frontend (+backend) | nextjs-builder, e2e-tester |
| 14 | Admin III: cash book, accounts, inventory, reports | frontend (+backend) | nextjs-builder, e2e-tester |
| 15 | Hardening, SEO, docs, deploy | both | security-reviewer, a11y-perf-auditor, docs-writer |

### Phase 1 — Bootstrap, documentation & Claude Code setup

**Goal:** দুই repo-তে tooling, CLAUDE.md, agents, commands, docs skeleton আর empty CI — যাতে পরের সব phase একই নিয়মে চলে।

```text
You are setting up two separate repos for "Mrittika Catering Service" (mrittikacateringservice.com):
/storage/Mrittika/Mrittika_backend  (NestJS + Prisma + PostgreSQL)  remote: muhammadMilon/Mrittika-Backend
/storage/Mrittika/Mrittika_frontend (Next.js App Router)            remote: muhammadMilon/Mrittika-Frontend
Nothing may be created directly in /storage/Mrittika — only inside these two repos.

Read the full project plan I paste below (sections 1–7) and then, for EACH repo:
1. Create docs/PROJECT_PLAN.md (the full plan), docs/business-rules.md (dala variants 2/3/4/6/8/10,
   program menu, set menu, delivery charge added after order, bilingual rules, Excel cash book /
   daily accounts / stock formulas), docs/PROGRESS.md, docs/adr/0001-stack.md (check latest stable
   versions now and pin them), CHANGELOG.md, README.md, CONTRIBUTING.md.
2. Create CLAUDE.md following section 7.2, tailored to the repo.
3. Create .claude/agents/ for the agents in section 7.3 that belong to this repo, each with a
   precise description, tool list and system prompt. Create .claude/commands/phase.md, review.md, ship.md.
4. Tooling: pnpm, .nvmrc (Node LTS), TypeScript strict, ESLint flat config, Prettier, Husky +
   lint-staged, commitlint (conventional), .editorconfig, .gitignore, .env.example.
5. GitHub: .github/workflows/ci.yml (install, lint, typecheck, test, build — placeholders allowed
   until code exists), codeql.yml, dependabot.yml, PULL_REQUEST_TEMPLATE.md, ISSUE_TEMPLATE/.
6. Frontend only: install the ui-ux-pro-max skill into .claude/skills per its GitHub README
   (https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) and reference it from the ui-designer agent.
Do not scaffold Nest/Next apps yet. Write docs/phases/phase-01.md first, wait for my approval,
then implement, commit on branch chore/phase-01-bootstrap, push, open PRs.
```

**Done when:** দুই repo-তে CLAUDE.md + agents + docs আছে; CI workflow green (placeholder); `git ls-files` root-এ কিছু নেই।

### Phase 2 — Backend foundation

**Goal:** চলমান NestJS app, config, Prisma connection, logging, error format, Swagger, Docker, real CI।

```text
Phase 2 (backend). Read CLAUDE.md, docs/PROJECT_PLAN.md and docs/PROGRESS.md first.
Scaffold NestJS in this repo (pnpm, strict TS). Implement:
- ConfigModule with zod-validated env (DATABASE_URL, REDIS_URL, JWT secrets, CORS_ORIGINS, CLOUDINARY_*).
- PrismaModule + PrismaService (graceful shutdown), empty schema with datasource only.
- Global: ValidationPipe/nestjs-zod, exception filter returning {statusCode, code, message, details, requestId},
  response envelope for lists {data, meta:{page, pageSize, total}}, nestjs-pino logging with request id,
  Helmet, CORS allowlist, @nestjs/throttler, API prefix /api/v1, URI versioning.
- HealthModule (/api/v1/health: db + redis), Swagger at /api/docs + script `openapi:export` -> docs/api/openapi.json.
- docker-compose.yml (postgres:16, redis:7, api), multi-stage Dockerfile, Makefile-free pnpm scripts.
- Jest unit + e2e setup with Testcontainers; one e2e test for /health.
- CI: real lint/typecheck/test/build with a postgres service; upload openapi.json as an artifact.
Use the nest-architect agent for structure and api-tester for tests. Plan first in docs/phases/phase-02.md.
```

**Done when:** `docker compose up` → `/api/v1/health` 200; Swagger খোলে; CI green।

### Phase 3 — Database schema & seed

**Goal:** Section 5-এর পুরো Prisma schema, migration, আর আপনার Excel/screenshot থেকে realistic seed।

```text
Phase 3 (backend). Using docs/PROJECT_PLAN.md section 5 and docs/business-rules.md, design the complete
prisma/schema.prisma: identity, catalog (Category, Product, ProductVariant with persons 2/3/4/6/8/10,
DalaComponent), menus (ProgramMenu tiers BASIC/STANDARD/PREMIUM, SetMenu), orders (Order, OrderItem with
name snapshots, OrderStatusHistory, Payment with method CASH/BKASH/NAGAD/BANK and isAdvance), delivery
(DeliveryZone, Rider, RiderPayout), EventBooking, inventory (InventoryItem, StockMovement, StockDaySnapshot),
purchases (Supplier, Purchase, PurchaseLine, SupplierPayment), expenses (ExpenseCategory, Expense,
RecurringExpense), content (HeroSlide, GalleryAlbum, GalleryImage, Review, Page, SiteSetting,
BusinessProfile), system (AuditLog, Notification, Counter).
Rules: money Decimal(12,2); bilingual fields nameBn (required) + nameEn (optional); soft delete; indexes on
phone, orderNo, createdAt, status; enums for every closed set; deliveryCharge nullable.
Write prisma/seed.ts with seed-data/*.ts: categories (চিকেন আইটেম, বিফ আইটেম, মাটন আইটেম, ফিশ আইটেম,
ভাত / বিরিয়ানি / পোলাও, ভর্তা ও ভাজি, ডেজার্ট, পানীয়, ডালা, প্রোগ্রাম ম্যানু, সেট ম্যানু), dala products
(Beef Shahi Dala, Mutton Shahi Dala, Khandani Dala, Double Khandani Dala, Majbani Polaw Dala, Othity Appayan
Dala) each with 6 person variants and PLACEHOLDER prices clearly flagged, delivery zones of Chattogram
(Kotowali, Pahartoli, Akhtaruzzaman, Baizid, Rawzan, DC Road, Halishahar, Chowkbazar, Eidgah, Hathazari,
Lalkhan Bazar …), riders, inventory items with unit cost from the stock sheet (Chini Gura 190, Bashmoti 350,
Chicken Roast 42.5, Durus 220, Prawn 120, Pampit 65, Orosh Beef 950 …), purchase and expense categories,
recurring expenses Marketing 3000/day and Daily Cost 5050/day, a SUPER_ADMIN from env.
Add ERD generation (prisma-erd-generator) to docs/erd.svg. Tests: seed runs idempotently on a fresh DB.
```

**Done when:** `pnpm db:migrate && pnpm db:seed` দুবার চালালেও error নেই; `docs/erd.svg` আছে।

### Phase 4 — Auth, RBAC, users & customers

**Goal:** Admin staff login (role-based) আর customer phone/OTP login + guest checkout।

```text
Phase 4 (backend). Implement AuthModule, UsersModule, CustomersModule, AuditModule.
- Admin: email+password (argon2), JWT access 15m in Authorization header, refresh token rotation stored
  hashed in DB and sent as httpOnly Secure SameSite=Lax cookie; logout revokes; reuse detection.
- Roles SUPER_ADMIN, MANAGER, ACCOUNTANT, KITCHEN, RIDER with @Roles() + RolesGuard and a permission matrix
  documented in docs/rbac.md (e.g. ACCOUNTANT: accounts/inventory/reports read+write, orders read-only;
  RIDER: own assigned orders only; KITCHEN: today's orders + consumption entry).
- Customer: phone OTP (BD format 01[3-9]XXXXXXXX), OTP hashed, 5 min expiry, 5 attempts, throttled; SMS sent
  through a NotificationProvider interface with a console provider for dev. Guest checkout upserts Customer by phone.
- Customer profile, addresses CRUD (area -> DeliveryZone).
- Staff CRUD for SUPER_ADMIN, password reset, deactivate.
- AuditLog interceptor recording actor, action, entity, before/after for all mutating admin routes.
Tests: e2e for login, refresh rotation, role denial (403), OTP flow, rate limit. Run security-reviewer at the end.
```

**Done when:** প্রতিটা role-এর allowed/denied e2e test pass; security-reviewer-এর কোনো blocker নেই।

### Phase 5 — Catalog, menus, content & media API

**Goal:** Website-এ যা দেখাবে তার সব public + admin endpoint।

```text
Phase 5 (backend). Implement CatalogModule, MenusModule, ContentModule, MediaModule.
Public (cached, ?locale=bn|en returns resolved name/description with fallback to bn):
- GET categories (tree, sorted), products (filters: category, kind, priceMin/Max, inStock, isHot, search
  on nameBn/nameEn with pg_trgm, sort: default|price_asc|price_desc|newest|popular, page, pageSize 9/12/18/24),
  product by slug with variants (persons + price) and dala components, related products.
- GET program-menus (tiers with items, perHeadPrice, minGuests), set-menus, hero-slides, gallery albums/images,
  approved reviews (paginated, avg rating), pages by slug (about, policy, terms), site settings, business profile.
- POST reviews (name, phone optional, rating 1-5, text; pending approval; throttled; honeypot).
Admin CRUD for all of the above with RBAC, reorder endpoints (sortOrder), bulk price update for variants,
stock status toggle, duplicate product. MediaModule: Cloudinary signed upload, delete, folder per entity.
Slugs generated from nameEn or transliterated nameBn, unique. Swagger examples in Bangla.
Tests: filters/sort/pagination, locale fallback, review moderation, upload signature.
```

**Done when:** Swagger-এ সব endpoint example সহ; seed data দিয়ে `/products?category=dala&pageSize=12` সঠিক result দেয়।

### Phase 6 — Orders, payments, delivery & event bookings API

**Goal:** পুরো order lifecycle — delivery charge পরে যোগ করা, multiple payment, rider, event booking।

```text
Phase 6 (backend). Implement OrdersModule, PaymentsModule, DeliveryModule, BookingsModule, NotificationsModule.
Checkout (public, guest or customer): validate cart lines (productId, variantId, qty) against live prices and
stock; recompute subtotal server-side; capture name, phone, zone, address, scheduledAt (min lead time from
settings), notes, payment intent (COD/bKash/Nagad manual with trxId). Create Order with deliveryCharge=null,
status PENDING_CONFIRMATION, orderNo from Counter (MCS-000001), item name snapshots (bn+en).
State machine (documented + enforced): PENDING_CONFIRMATION -> CONFIRMED (requires deliveryCharge set) ->
PREPARING -> OUT_FOR_DELIVERY (requires rider) -> DELIVERED; CANCELLED from any pre-delivery state with reason.
Admin: set/edit delivery charge (suggestedCharge from zone shown), discount, assign rider, change status,
add payments (method, amount, isAdvance, trxId, receivedBy), refunds; paidAmount/due/paymentStatus derived.
Notifications (BullMQ jobs): order received, delivery charge set with final total, out for delivery, delivered
— SMS provider interface + WhatsApp click-to-chat link + email; templates in bn and en.
Public tracking: GET /orders/track?orderNo&phone. Customer: my orders.
Invoice / cash memo PDF (pdfkit, Bangla font embedded) and a kitchen ticket PDF.
Rider endpoints: my deliveries today, mark delivered, collect cash (creates Payment).
EventBooking: public request (eventType, date, guests, venue, programMenuId, notes) -> admin quote ->
confirm with advance -> complete; converts to an Order when confirmed.
Tests: price tampering rejected, illegal transitions rejected, partial payments, rider scope, tracking privacy.
```

**Done when:** Postman/e2e দিয়ে order → DC set → payment (advance + rest) → delivered পুরো flow pass; due সঠিক।

### Phase 7 — Inventory, purchases, expenses & reports API

**Goal:** Excel-এর তিনটা sheet-এর হিসাব backend-এ, একই layout-এ Excel export সহ।

```text
Phase 7 (backend). Implement InventoryModule, PurchasesModule, ExpensesModule, AccountsModule, ReportsModule.
- InventoryItem CRUD (nameBn/En, unit, unitCost, reorderLevel). StockMovement: OPENING, PURCHASE (auto from
  purchase lines), CONSUMPTION (kitchen entry, per day), WASTE, ADJUSTMENT. Nightly BullMQ job writes
  StockDaySnapshot; closing(d) = opening(d) + purchase(d) - consumption(d) - waste(d) ± adjustment(d);
  opening(d+1) = closing(d). Low-stock list.
- Purchases with lines and category (GROCERY, CHICKEN, BEEF, VURI, KOLIJA, KACHCHI, LEG_ROAST, MUTTON, FISH,
  SHUTKI, VEGETABLE, EGG, DOI, DALA, PACKAGING), supplier, paid vs due; SupplierPayment; creditor ledger.
- Expenses with categories (MARKETING, DAILY_COST, GAS, TRANSPORT, SNACKS, UTILITIES, RIDER, OTHER);
  RecurringExpense auto-posted daily by a job (editable/skip per day). RiderPayout entries.
- Reports (JSON + Excel via exceljs + PDF):
  1) Daily Cash Book for a date: rows = orders (rider, status, area, phone, orderNo, food details, persons,
     cash, bKash, bank, Nagad, advance, DC) + cost details/payments (rider, bazar, creditor, bKash out) +
     totals — same column order and colours as the owner's sheet (see docs/business-rules.md).
  2) Daily Accounts for a month: per day sale, persons, purchase per category, expenses per category, net.
  3) Daily Stock Statement: item, unit cost, opening qty/value, purchase qty/value, total, consumption,
     closing qty/value — matching the stock sheet columns.
  4) P&L by range, sales by item/category, rider summary, zone heatmap, dashboard KPIs (today/7d/30d:
     orders, sales, persons served, avg order value, due outstanding, top items).
- Optional importer: upload the existing .xlsx (cash book / daily accounts / stock) to backfill history,
  with a dry-run preview and row-level errors.
Tests: formula correctness using the real sample rows (e.g. Chicken Roast 13 + 160 - 63 = 110, value 4675),
report totals equal sum of rows, Excel file opens and column headers match.
```

**Done when:** sample data দিয়ে generated Excel আপনার পুরনো sheet-এর পাশে রেখে মিলিয়ে দেখা হয়েছে; সব formula test pass।

### Phase 8 — Frontend foundation & design system

**Goal:** Next.js app, brand tokens, fonts, bn/en routing, layout shell, restyled component library, typed API client।

```text
Phase 8 (frontend). Read CLAUDE.md, docs/PROJECT_PLAN.md (sections 3, 6) and PROGRESS.md.
1. Scaffold Next.js (App Router, TS strict, src/, Turbopack, output: standalone). Tailwind v4 with tokens from
   section 6.1 in styles/tokens.css; shadcn/ui init; framer-motion; Phosphor icons.
2. Fonts via next/font/google: Fraunces + Manrope (en), Tiro Bangla + Anek Bangla (bn); locale-aware font
   stacks and line-heights.
3. next-intl with /bn (default) and /en, middleware, messages/bn.json + en.json, language switcher that keeps the
   current path, lib/format for ৳ currency, optional Bangla digits, dates (bn-BD / en-GB).
4. API layer: `pnpm api:sync` pulls backend docs/api/openapi.json (path from env or ../Mrittika_backend) and generates
   src/lib/api/schema.d.ts with openapi-typescript; openapi-fetch client; TanStack Query provider; server fetch
   helpers with revalidate tags.
5. Layout shell: top bar (phone, delivery area), header (logo, search with suggestions, account, wishlist,
   cart with total), nav (Categories drawer, Business Card, Gallery, Reviews, Shop, About), footer, floating
   WhatsApp/Call, skip link, 404/500 pages, loading skeletons.
6. Component library in components/ui: button, input, select, segmented control, drawer, dialog, toast, badge,
   skeleton, tabs, carousel. Use the ui-designer agent with the ui-ux-pro-max skill; source ideas from
   21st.dev and kokonutui (npx shadcn add …) and restyle to tokens. Build a /[locale]/styleguide page.
7. Vitest + Testing Library, Playwright config, i18n key parity test, CI (lint, typecheck, test, build, e2e smoke).
Follow the "not AI-looking" rules strictly. Verify with Playwright MCP screenshots at 375px and 1440px.
```

**Done when:** styleguide page দুই language-এ ঠিক দেখায়; i18n-checker clean; Lighthouse a11y ≥ 95।

### Phase 9 — Public pages

**Goal:** Home, Business Card, About, Gallery, Reviews, Policy, Contact — সব content backend থেকে।

```text
Phase 9 (frontend). Build the public pages with RSC data from the API (revalidate via tags):
- Home: asymmetric hero with HeroSlides (real photo, Bangla headline, two CTAs: অর্ডার করুন / প্রোগ্রাম বুকিং),
  Dala strip ("কতজনের জন্য?" 2/3/4/6/8/10 chips that deep-link to the dala listing filtered by persons),
  food-wise category carousel, featured / HOT items, Program Menu tiers (Basic, Standard, Premium) shown like a
  printed menu card, Set Menu teaser, why-us (wedding, corporate, home party, hygienic kitchen, on-time delivery,
  custom menu), stats from settings, approved reviews, delivery-area note, final CTA.
- Business Card: profile photo, name, tagline, address, stats, Call / WhatsApp / Directions / Email / Booking,
  services, contact cards, social links, QR code and vCard download.
- About: profile, event coverage, food quality, custom menu, service commitment, menu highlights chips,
  Google Map embed, quick order card — all from Page + SiteSetting.
- Gallery (albums, masonry, lightbox with keyboard), Reviews (list, rating summary, submit form with
  validation and pending notice), Policy / Terms (rich text), Contact.
- SEO: generateMetadata per locale, hreflang alternates, OpenGraph images, JSON-LD (FoodEstablishment /
  CateringService, Review, BreadcrumbList).
Motion: subtle section reveal, image hover zoom, respect prefers-reduced-motion. No generic 3-card grids
everywhere — vary layouts per section. Screenshot every page at mobile and desktop and self-review.
```

**Done when:** সব page bn/en-এ; content admin-এর data থেকে আসে, hard-coded নয়; Playwright smoke pass।

### Phase 10 — Shop, ডালা, program menu & set menu

**Goal:** Demo-র shop functionality + Mrittika-র person-size selector ও menu experience।

```text
Phase 10 (frontend). Build:
- /shop and /category/[slug]: category icon strip, price range filter, in-stock toggle, sort select,
  page size 9/12/18/24, grid/list toggle, URL-synced filters (shareable), pagination, empty state.
- ProductCard: photo, nameBn (or nameEn on /en with fallback), stock badge, HOT badge, price; for DALA products
  a compact person picker (২·৩·৪·৬·৮·১০) that updates price with a small animated number; Add to cart / Buy now;
  out of stock -> "বিস্তারিত" link.
- Product detail: gallery, DalaSizePicker (segmented, shows "প্রতি জন ~৳X"), what's inside the dala
  (DalaComponent list), qty stepper, notes, add to cart, related items, sticky mobile add-to-cart bar.
- /program-menu: tiers side by side as printed menus, guest count input -> estimated total (perHead × guests),
  "বুকিং রিকোয়েস্ট" form (event type, date, guests, venue, phone, notes) -> POST booking -> confirmation.
- /set-menu: set cards with item list, per-person price, min qty, add to cart.
- Search page + header search suggestions (debounced, highlights Bangla matches).
- Wishlist (Zustand persisted, synced to account when logged in).
Tests: filter URL sync, variant price change, booking form validation, Playwright flow browse -> add dala 6 জন.
```

**Done when:** একটা ডালা ৬ জনের variant select করে cart-এ গেলে সঠিক price; program menu booking backend-এ পৌঁছায়।

### Phase 11 — Cart, checkout, order tracking & customer account

**Goal:** Delivery charge পরে যোগ হওয়ার rule সহ পুরো ordering flow।

```text
Phase 11 (frontend, run with --add-dir ../Mrittika_backend to fix any contract gaps). Build:
- CartDrawer (slide-in, line items with variant "৪ জনের", qty, remove, subtotal, note "ডেলিভারি চার্জ অর্ডার
  কনফার্মের সময় যোগ হবে"), /cart page.
- /checkout stepper: contact (name, phone with BD validation, optional OTP login), delivery (zone select,
  address, preferred date/time with lead-time rule from settings), payment choice (Cash on delivery, bKash /
  Nagad manual with trxId field and merchant number from settings), review. Server re-validates prices; show
  any changed price before placing. Submit -> /order/[orderNo] success page with timeline and WhatsApp share.
- /track: orderNo + phone -> OrderTimeline (status history, delivery charge once set, total, paid, due).
- Account: OTP login, my orders (status, reorder button), addresses, wishlist, profile.
- Analytics events (view_item, add_to_cart, begin_checkout, purchase) behind a consent-light wrapper.
Tests: Playwright full path guest checkout -> track shows "Delivery charge pending" -> (seeded admin sets DC via
API) -> track shows final total. Unit tests for cart math in integer paisa.
```

**Done when:** guest ও logged-in দুইভাবেই order হয়; DC set হওয়ার আগে ও পরে tracking page সঠিক দেখায়।

### Phase 12 — Admin I: shell, dashboard, catalog & content

**Goal:** Professional admin layout, KPI dashboard, আর সব catalog/content admin থেকে manage।

```text
Phase 12 (frontend). Build /[locale]/admin:
- Auth: login page, token refresh via httpOnly cookie route handlers, middleware protection, role-aware
  sidebar (collapsible, grouped: Overview, Sales, Kitchen & Stock, Accounts, Content, Settings), command
  palette (⌘K) for navigation and quick actions, breadcrumb, user menu, bn/en toggle.
- Dashboard: KPI cards (today's orders, sales, persons served, due outstanding, pending delivery charges,
  low stock), sales vs target 30-day chart, orders by status, top items, zone heatmap, recent orders table,
  calendar heatmap of daily net (green/red like the owner's sheet).
- Catalog: categories (drag reorder, icon upload), products (DataTable with search/filter/bulk actions;
  form with nameBn required + nameEn, descriptions, images drag-drop to Cloudinary, kind, HOT/featured,
  stock status, variants editor with persons 2/3/4/6/8/10 and prices, dala components), program menus,
  set menus, bulk price editor.
- Content: hero slides, gallery albums, reviews moderation queue, pages rich-text editor (bn/en tabs),
  site settings (phones, WhatsApp, bKash/Nagad numbers, address, map, social, stats, order lead time),
  business profile.
Shared admin components: DataTable (TanStack, server pagination, column visibility, CSV export), FormSheet,
MoneyInput (৳), StatusPill, ConfirmDialog, EmptyState. Dense but calm design: neutral surfaces, clay only for
primary actions, tabular numbers. Every mutation shows optimistic UI + toast and respects RBAC.
```

**Done when:** admin থেকে নতুন ডালা (৬ variant) তৈরি করলে website-এ সাথে সাথে দেখায়; KITCHEN role catalog edit করতে পারে না।

### Phase 13 — Admin II: orders, bookings, riders & customers

**Goal:** দিনের order চালানোর screen — DC set, rider, payment, print।

```text
Phase 13 (frontend, --add-dir ../Mrittika_backend). Build:
- Orders: tabs by status + board view (kanban drag between allowed states only), DataTable with filters
  (date, zone, rider, payment status, source), new-order sound/notification (polling or SSE).
- Order detail drawer: customer, items with variants, notes, scheduled time, zone suggested charge ->
  "Set delivery charge" (sends customer notification), discount, assign rider, status timeline, payments panel
  (add cash/bKash/Nagad/bank, advance flag, trxId), due, print cash memo and kitchen ticket (PDF from API),
  WhatsApp customer button, audit trail.
- Manual order entry for phone/WhatsApp orders (source PHONE/WHATSAPP) with fast keyboard flow.
- Bookings: requests -> quote -> confirm with advance -> convert to order; calendar view of upcoming events.
- Riders: list, today's assignments, cash collected, payouts. Rider mobile view (/admin/rider) for RIDER role:
  my deliveries, call customer, mark delivered, collect cash.
- Customers: list, profile with order history, lifetime value, due, notes. Delivery zones CRUD.
Tests: Playwright — place order on site, admin sets DC 150, assigns Rifat, adds advance 500 + cash rest,
marks delivered; order shows paid; rider sees only own orders.
```

**Done when:** উপরের Playwright scenario pass; manual phone order ৩০ সেকেন্ডের মধ্যে entry করা যায়।

### Phase 14 — Admin III: cash book, accounts, inventory & reports

**Goal:** Excel sheet তিনটার replacement screen।

```text
Phase 14 (frontend, --add-dir ../Mrittika_backend). Build:
- Daily Cash Book (/admin/cash-book?date=): spreadsheet-like grid with the same column order as the owner's
  sheet (rider, status, area, phone, CM no, food details, persons, cash, bKash, bank, Nagad, advance, DC) on
  the left and cost details / payments out (rider, bazar, creditor, bKash) on the right, sticky totals row,
  day tabs (prev/next like the sheet tabs), inline edit where allowed, Excel and PDF export.
- Purchases: quick entry form (date, supplier, category, lines from inventory items with qty + unit cost,
  paid, due), list, supplier/creditor ledger with payments.
- Expenses: entry, recurring expenses (Marketing 3000, Daily Cost 5050) with skip/edit per day, list by category.
- Kitchen consumption entry (KITCHEN role): today's items, qty used, waste.
- Inventory: items CRUD, Daily Stock Statement grid (opening, purchase, total, consumption, closing — qty and
  value), low-stock alerts, stock adjustment with reason.
- Daily Accounts (/admin/accounts?month=): month grid (sale, persons, purchase categories, expense
  categories, net) with red/green highlighting vs target, charts, Excel export in the original layout.
- Reports: P&L range, sales by item/category, rider summary, zone report; all exportable.
- Staff & roles management, audit log viewer with filters.
Tests: Excel export header snapshot tests; Playwright entry of a purchase updates stock statement and
daily accounts totals.
```

**Done when:** এক দিনের real data entry করে system-এর Cash Book, Daily Accounts ও Stock Excel export পুরনো sheet-এর সাথে মিলে যায়।

### Phase 15 — Hardening, SEO, performance, documentation & deployment

**Goal:** Production-ready, documented, deployed।

```text
Phase 15 (both repos, one at a time). 
Backend: security-reviewer full audit (OWASP API Top 10, RBAC matrix test, rate limits, upload limits,
SQL/ORM safety, secrets), k6 load test on catalog + checkout, DB indexes from EXPLAIN, Prisma migrate deploy
in release workflow, Docker image to GHCR, nightly pg_dump backup job to off-site storage, Sentry,
uptime health check, README with setup/runbook, docs/api, docs/deployment.md.
Frontend: a11y-perf-auditor (axe on all pages, Lighthouse CI budgets: LCP < 2.5s on 4G, CLS < 0.1, a11y ≥ 95),
image optimisation, sitemap.xml + robots.txt per locale, JSON-LD validation, OG images, PWA manifest + icons,
error boundaries, Sentry, full Playwright regression in CI, README, docs/DESIGN_SYSTEM.md final.
Deployment: Docker Compose on the VPS (api, postgres, redis, frontend standalone) behind Nginx with Let's Encrypt
for mrittikacateringservice.com and api.mrittikacateringservice.com; GitHub Actions deploy job over SSH on tag
v*; staging environment first. Write docs/handover.md for the owner: how to add a dala, set delivery charge,
enter purchases, export the cash book (bn and en). Tag v1.0.0 in both repos.
```

**Done when:** দুই repo-তে v1.0.0 tag; live site-এ end-to-end order হয়েছে; backup restore একবার test করা হয়েছে।

## 9. CI/CD, testing, documentation & deployment

দুই repo সম্পূর্ণ আলাদা pipeline চালাবে; একমাত্র যোগসূত্র `openapi.json`।

| Workflow | Backend | Frontend |
| --- | --- | --- |
| `ci.yml` (PR + main) | install → lint → typecheck → unit → e2e (postgres + redis service) → build → `openapi:export` artifact | install → `api:sync` (committed schema) → lint → typecheck → i18n parity → unit → build |
| `e2e.yml` | — | Playwright against built app + backend Docker image from GHCR, seeded DB |
| `lighthouse.yml` | — | Lighthouse CI budgets on home, shop, product, checkout |
| `codeql.yml` / Dependabot | weekly | weekly |
| `release.yml` (tag `v*`) | Docker image → GHCR, `prisma migrate deploy`, SSH deploy | Docker image → GHCR, SSH deploy |
| `contract-check` | openapi.json diff comment on PR (breaking change label) | fails if generated schema is stale |

**Testing targets:** backend services ≥ 80% line coverage, প্রতিটা endpoint-এর অন্তত একটা e2e; frontend critical flows (browse → ডালা select → checkout → track; admin order → DC → payment → delivered; purchase → stock) Playwright-এ।

**Branching:** `main` protected (CI required, 1 review — আপনি বা `code-reviewer` report); `feat/phase-NN-*` branch; squash merge; Conventional Commits থেকে auto CHANGELOG।

**Documentation per repo:** README (setup in 5 commands), CONTRIBUTING, `docs/PROJECT_PLAN.md`, `docs/PROGRESS.md`, `docs/phases/phase-NN.md`, `docs/adr/`, `docs/business-rules.md`; backend-এ `docs/api/` + `docs/rbac.md` + `docs/erd.svg`; frontend-এ `docs/DESIGN_SYSTEM.md`; শেষে `docs/handover.md` (owner-এর জন্য বাংলায়)।

**Environments:** local (docker compose) → staging (`staging.mrittikacateringservice.com`) → production। Deployment target আপনার Hostinger VPS-এ Docker Compose + Nginx + Let's Encrypt; চাইলে frontend Vercel-এ রেখে শুধু API VPS-এ — Phase 15-এ ঠিক করবেন।

## 10. Open questions & risks

এগুলো Phase 3 (seed) ও Phase 6 (orders)-এর আগে ঠিক করতে পারলে rework কম হবে।

- [ ] প্রতিটা ডালার ২/৩/৪/৬/৮/১০ জনের **real price** ও ভেতরে কী কী item থাকে (Phase 3-এ placeholder যাবে)।
- [ ] Program Menu-র Basic / Standard / Premium tier-এ কী item ও per-head price; minimum guest কত?
- [ ] Set Menu list ও price।
- [ ] Delivery area শুধু চট্টগ্রাম city? Zone অনুযায়ী suggested DC (Excel-এ ১০০–৩৫০ দেখা যাচ্ছে)।
- [ ] Order lead time — কত ঘণ্টা আগে order দিতে হবে? Same-day order চলবে?
- [ ] Online payment: শুরুতে bKash/Nagad manual (trxId) নাকি payment gateway (SSLCommerz / bKash PGW) লাগবে?
- [ ] SMS provider কোনটা (আছে কি না, sender ID)?
- [ ] Logo, brand photo, food photography — আছে, নাকি shoot করতে হবে? ("AI-look" এড়াতে real photo সবচেয়ে বড় factor)
- [ ] পুরনো Excel history import করতে চান কি না (Phase 7 importer)।
- [ ] Admin user কারা — কোন staff কোন role পাবে।

**Risks**

| Risk | Mitigation |
| --- | --- |
| দুই repo-র API mismatch | OpenAPI contract + generated types + contract-check CI |
| বাংলা font / PDF-এ ভাঙা যুক্তাক্ষর | Anek/Tiro Bangla embed, PDF snapshot test with real Bangla names |
| Claude long-session context হারানো | প্রতিটা phase আলাদা session, `PROGRESS.md` + `docs/phases/` থেকে শুরু |
| UI generic দেখানো | DESIGN\_SYSTEM rules, ui-designer + code-reviewer "AI-look" check, real photos |
| Price tampering / ভুল total | Server-side recompute, integer paisa math, e2e test |
| Data loss | Nightly pg\_dump off-site + restore drill in Phase 15 |
