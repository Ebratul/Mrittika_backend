# Business rules

Domain rules for Mrittika Catering Service, Chattogram. Both repos keep an identical copy; change both in the
same PR pair. Where the owner has not decided something yet, the rule is marked **OPEN** and listed at the end.
Numbers labelled _illustrative_ exist only to show the arithmetic and are not real prices.

## 1. Products

### 1.1 Dala (ডালা) packages

A dala is a tray meal sold by party size. One dala product (for example Beef Shahi Dala) has one **variant per
person count**: 2, 3, 4, 6, 8 and 10 persons. Each variant has its own price and SKU; prices are not derived
from each other.

- Known dala products: Beef Shahi Dala, Mutton Shahi Dala, Khandani Dala, Double Khandani Dala,
  Majbani Polaw Dala, Othity Appayan Dala.
- Real prices and contents per variant: **OPEN**. Phase 3 seeds placeholder prices flagged as such.
- The UI shows an approximate per-person price: `variant price ÷ persons`.

_Illustrative:_ a 6-person variant priced ৳3,000 shows "প্রতি জন ~৳500".

### 1.2 Program Menu (প্রোগ্রাম ম্যানু)

Event catering for weddings, aqiqah, milad and corporate events.

- Tiers: `BASIC`, `STANDARD`, `PREMIUM`, exactly one program menu per tier. Each tier has a fixed item list, a
  `perHeadPrice` and `minGuests`.
- Estimate = `perHeadPrice × guests`, with `guests ≥ minGuests`.
- The customer sends a booking request; nothing is charged online. Booking flow:

  ```
  REQUESTED → QUOTED → CONFIRMED → COMPLETED
       └──────────┴─────────┴──→ CANCELLED
  ```

  REQUESTED: customer submitted event type, date, guests, venue, tier, notes.
  QUOTED: admin set `quotedAmount`. CONFIRMED: customer accepted and paid an advance; the booking is converted
  into an Order. COMPLETED: event served.

- Tier items, per-head prices and minimum guests: **OPEN**.

_Illustrative:_ per-head ৳600, 150 guests → estimate ৳90,000. With `minGuests = 50`, 40 guests is rejected.

### 1.3 Set Menu (সেট ম্যানু)

A fixed list of items with a minimum quantity `minQty`, priced **per person** (decided 2026-10-27):
line total = `pricePerPerson × qty`, `qty ≥ minQty`, where `qty` is the number of persons. Set menu list and
prices: **OPEN**.

### 1.4 À la carte items and combos

Products of kind `ITEM` or `COMBO` in admin-managed categories (চিকেন, বিফ, মাটন, ফিশ আইটেম; ভাত / বিরিয়ানি /
পোলাও; ভর্তা ও ভাজি; ডেজার্ট; পানীয়). They have stock status (in / out of stock) and optional HOT and featured flags.

## 2. Orders

### 2.1 Delivery charge is set after the order

Checkout never charges delivery.

1. Checkout shows the subtotal and the note "ডেলিভারি চার্জ পরে যোগ হবে".
2. The server recomputes the subtotal from live prices and creates the order with `deliveryCharge = null` and
   status `PENDING_CONFIRMATION`.
3. Admin sees the zone's `suggestedCharge` as a hint and sets the actual delivery charge.
4. Setting the charge allows the move to `CONFIRMED`; the customer receives the final total by SMS/WhatsApp.

Delivery charges seen in the Excel cash book range from ৳100 to ৳350. Per-zone suggested charges: **OPEN**.

### 2.2 Totals and payments

```
total = subtotal − discount + deliveryCharge
paid  = Σ payments.amount
due   = total − paid
```

- Until `deliveryCharge` is set the total is provisional; tracking and invoices show "delivery charge pending".
- Payment methods: `CASH`, `BKASH`, `NAGAD`, `BANK`. One order can have many payments (the Excel shows split
  receipts and separate advances). A payment marked `isAdvance` was taken before delivery.
- A refund is its own payment row with a **negative** amount that points at the payment it refunds
  (`refundOfId`), so `paid = Σ payments.amount` already nets refunds. A refund never exceeds what is left of the
  original payment.
- bKash can be paid online (ADR 0012): the customer pays what is due at that moment, recorded as an advance with
  its TrxID. A delivery charge set afterwards is collected on delivery. Refunding the row here does not send the
  money back; that is done in bKash's merchant panel. Nagad, and bKash while online payment is off, are recorded
  manually with the transaction ID.
- Money is `Decimal(12,2)` in the database and integer paisa in UI arithmetic.

_Worked example_ (subtotal illustrative; delivery charge, advance and rider from the Phase 13 test scenario):

| Step                            | Subtotal | Discount |  DC |               Total |  Paid |                 Due |
| ------------------------------- | -------: | -------: | --: | ------------------: | ----: | ------------------: |
| Order placed                    |    4,000 |        0 |   — | 4,000 (provisional) |     0 | 4,000 (provisional) |
| Admin sets DC 150               |    4,000 |        0 | 150 |               4,150 |     0 |               4,150 |
| Advance via bKash 500           |          |          |     |               4,150 |   500 |               3,650 |
| Rider Rifat collects cash 3,650 |          |          |     |               4,150 | 4,150 |                   0 |

### 2.3 Order state machine

```
PENDING_CONFIRMATION → CONFIRMED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
```

| Transition                                                         | Guard                                                |
| ------------------------------------------------------------------ | ---------------------------------------------------- |
| PENDING_CONFIRMATION → CONFIRMED                                   | `deliveryCharge` is set                              |
| CONFIRMED → PREPARING                                              | none                                                 |
| PREPARING → OUT_FOR_DELIVERY                                       | a rider is assigned                                  |
| OUT_FOR_DELIVERY → DELIVERED                                       | none; the order then appears in that day's Cash Book |
| any state before DELIVERED → CANCELLED, including OUT_FOR_DELIVERY | a reason is recorded                                 |

- Every transition writes `OrderStatusHistory` and, for admin actions, `AuditLog`.
- Transitions not in the table are rejected by the API.
- These six states are the full set (decided 2026-10-27). A cancellation needs a reason, also when the rider is
  already on the way (the customer refuses or cannot be reached). A DELIVERED order is never cancelled; money goes
  back as a refund payment.

### 2.4 Order identity and customers

- Order numbers come from a counter: `MCS-000001`, `MCS-000002`, … (replaces the Excel "Cm No").
- A customer is identified by phone, stored in the canonical form `01[3-9]XXXXXXXX` (11 digits), unique. Guest
  checkout creates or reuses the customer by phone.
- Every phone number entered anywhere is normalised before validation: Bangla digits (০–৯) become ASCII, spaces,
  dashes, dots and brackets are removed, and a leading `+880` or `880` becomes `0`. So `+880 1712-345678`,
  `8801712345678` and `০১৭১২৩৪৫৬৭৮` are all `01712345678`. Anything else is rejected.
- Order sources: `WEB`, `PHONE`, `WHATSAPP`, `ADMIN`.
- Minimum lead time before `scheduledAt` comes from site settings. Value, and whether same-day orders are
  allowed: **OPEN**.

## 3. Language

- Bangla (`bn`) is the default locale, English (`en`) is secondary; routes `/bn/...` and `/en/...`.
- Every user-facing static string lives in `messages/bn.json` and `messages/en.json` with identical keys.
- Translatable database fields come in pairs: `nameBn` (required) and `nameEn` (optional). When `nameEn` is
  empty the English page shows `nameBn`. Same for descriptions.
- Order lines snapshot both names at checkout, so later renames do not change past orders.
- Currency is shown as ৳; Bangla digits are an optional display toggle.

## 4. Replacing the Excel workbooks

### 4.1 Daily Cash Book (one tab per day, e.g. 17.10.26)

Left block, one row per order, in this column order:

|   # | Excel column    | System field                    |
| --: | --------------- | ------------------------------- |
|   1 | Raider Name     | `Order.rider`                   |
|   2 | Status          | `Order.status` + payment status |
|   3 | Location / Area | `Order.zone`                    |
|   4 | Phone No        | `Customer.phone`                |
|   5 | Cm No           | `Order.orderNo`                 |
|   6 | Food Details    | order lines (product + variant) |
|   7 | Person          | Σ `OrderItem.persons`           |
|   8 | Receive: Cash   | payments, method CASH           |
|   9 | Receive: bKash  | payments, method BKASH          |
|  10 | Receive: bank   | payments, method BANK           |
|  11 | Receive: Nogod  | payments, method NAGAD          |
|  12 | Advance         | payments with `isAdvance`       |
|  13 | DC              | `Order.deliveryCharge`          |

Right block, cost details / payments out: Raidar (rider payouts), Bazar (market purchases), Creditor (supplier
payments), Bkash (bKash outflow). A totals row closes the sheet.

As built (Phase 7): Bazar is what purchases of the day paid on the spot (`paidAmount`); Bkash out is the day's
expenses paid by bKash (bKash supplier payments are already under Creditor); the payment columns of an order include its advances, so cash +
bKash + bank + Nagad is all money received for the day's orders. Confirm the Bkash reading with the owner. Export keeps this column order;
the sheet's colour scheme is **OPEN** until a sample workbook is available.

### 4.2 Daily Accounts (one sheet per month, one row per day)

| Group        | Columns                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------------- |
| Sale         | Date, Sale, Person                                                                                                   |
| Purchase     | Grocery, Chicken, Beef, Vuri, Kolija, Kachchi, Leg Roast, Mutton, Fish, Shutki, Vegetable, Egg, Doi, Dala, Packaging |
| Expense      | Marketing, Daily Cost, Gas, Transport, Snacks, Utilities                                                             |
| Result (new) | Net                                                                                                                  |

```
Sale(d)   = Σ sales of orders delivered on d
Person(d) = Σ persons of those orders
Net(d)    = Sale(d) − Σ Purchase(d) − Σ Expense(d)
```

Two points are **OPEN**: whether Sale includes the delivery charge (the cash book keeps DC in its own column),
and whether rider payouts (the cash book's Raidar column) are subtracted in Net.
Until decided, the report counts DC in Sale and shows it again in its own DC column, and shows rider payouts in
their own column without subtracting them, so either reading can be read off the sheet.

The sheet marks good and bad days red/green; the dashboard shows the same as a calendar heatmap against a daily
sales target (target value: **OPEN**).

### 4.3 Stock statement

Columns: Items Name, MRP (unit cost), Opening, Today Purchase, Total, Consumption, Closing.

```
Total(d)   = Opening(d) + Purchase(d)
Closing(d) = Total(d) − Consumption(d) − Waste(d) ± Adjustment(d)
Value      = qty × unitCost
Opening(d+1) = Closing(d)
```

Waste and Adjustment are new movement types; the Excel only has consumption.

_Verified against the owner's sheet,_ Chicken Roast (pcs, unit cost ৳42.5):

| Opening | Purchase | Total | Consumption | Closing |       Closing value |
| ------: | -------: | ----: | ----------: | ------: | ------------------: |
|      13 |      160 |   173 |          63 |     110 | 110 × 42.5 = ৳4,675 |

An item below its reorder level shows a low-stock warning.

### 4.4 Recurring expenses

Posted automatically every day, editable or skippable per day:

| Expense    | Default amount per day |
| ---------- | ---------------------: |
| Marketing  |                 ৳3,000 |
| Daily Cost |                 ৳5,050 |

Gas, Transport, Snacks and Utilities are entered manually.

### 4.5 Purchases and creditors

Each purchase has a category (GROCERY, CHICKEN, BEEF, VURI, KOLIJA, KACHCHI, LEG_ROAST, MUTTON, FISH, SHUTKI,
VEGETABLE, EGG, DOI, DALA, PACKAGING), a supplier, lines from inventory items, and a paid amount.
`paidAmount` is what was paid on the spot (the cash book's "Bazar" column); later payments to the supplier are
supplier payments (the "Creditor" column):

```
supplierDue = Σ (purchase.total − purchase.paidAmount) − Σ supplierPayment.amount
```

Purchase lines create PURCHASE stock movements.

## 5. Open questions

Collected while planning the build. Answer before the phase that needs them.

- [ ] Real price of every dala for 2/3/4/6/8/10 persons, and what each contains.
- [ ] Program Menu Basic / Standard / Premium: items, per-head price, minimum guests.
- [ ] Set Menu list and prices.
- [ ] Delivery area: Chattogram city only? Suggested delivery charge per zone (Excel shows ৳100–350).
- [ ] Order lead time: how many hours in advance? Are same-day orders allowed?
- [ ] Online payment: manual bKash/Nagad with trxId at launch, or a gateway (SSLCommerz / bKash PGW)?
- [ ] SMS provider, and is there a sender ID?
- [ ] Logo, brand photos, food photography: available, or does a shoot need to be arranged?
- [ ] Import old Excel history (Phase 7 importer)?
- [ ] Admin users: which staff member gets which role.

Raised while writing this document:

- [x] Can an order be cancelled once it is `OUT_FOR_DELIVERY`? Yes, with a reason; six states, no seventh.
- [ ] Daily sales target for the Daily Accounts heatmap.
- [ ] Does a day's Sale include delivery charges? Are rider payouts subtracted in Net?
- [x] Set Menu: priced per person or per set? Per person.
- [ ] A sample cash book workbook, so exports can match its colours.
