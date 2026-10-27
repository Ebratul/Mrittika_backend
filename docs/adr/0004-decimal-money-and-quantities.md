# 0004. Decimal for money and stock quantities

- Status: Accepted
- Date: 2026-10-27

## Context

The system replaces a cash book, a daily accounts sheet and a stock statement. Their totals must match the
owner's own arithmetic to the paisa: `110 × 42.50 = 4,675.00`, `Σ payments = total`, supplier dues, daily net.
Binary floating point cannot represent most decimal fractions (`0.105 × 0.10` is `0.010500000000000002` in
JavaScript), and errors add up over a month of rows. Stock is counted in pieces and in kilograms with grams
(`11.7 kg`).

## Decision

- Money columns are `Decimal @db.Decimal(12,2)` (up to ৳9,999,999,999.99). Stock quantities are
  `Decimal @db.Decimal(12,3)`. No `Float` column holds money or stock.
- Services calculate with `Prisma.Decimal` methods (`plus`, `times`, …) and never convert money to `number`.
  The API sends money as strings; the frontend does display arithmetic in integer paisa.
- Integer counts (persons, guests, order quantity, minimum quantity) are `Int`.
- Database checks guard the formulas the services must keep: the order total
  (`total = subtotal − discount + COALESCE(deliveryCharge, 0)`), the order line total
  (`lineTotal = unitPrice × quantity`) and the stock snapshot closing formula. Rounding of
  `quantity × unitCost` (3 × 2 decimals) to 2 decimals happens in the service, half up.

## Consequences

- Report totals are exact and testable with the owner's sample rows.
- `Decimal` objects need care in JSON and in tests (`toFixed(2)`), and `Number(x)` on money is a review blocker.
- 12 digits leave room for yearly totals; a single value above ৳10 billion would need a migration.
