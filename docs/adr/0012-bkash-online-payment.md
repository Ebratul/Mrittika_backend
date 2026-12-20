# 0012. bKash online payment

- Status: Accepted
- Date: 2026-12-20

## Context

Customers sent money by hand and typed a transaction ID that staff had to check. bKash offers a hosted payment
page (tokenized checkout v1.2.0-beta) with a public sandbox for trying it without a merchant account.

## Decision

- **Hosted page, no new dependency.** `BkashClient` calls four endpoints with `fetch`: token, create, execute and
  status. The customer types their number, OTP and PIN on bKash's page only.
- **Order first, then payment.** An order exists before bKash is opened, so a cancelled or failed payment leaves an
  order that can be paid again or in cash.
- **The browser is not believed.** The callback's `status` is a hint; money counts when execute or status says
  `Completed` with the expected amount. The result is an ordinary `Payment` row (method `BKASH`, advance, TrxID).
- **Each visit is stored** as an `OnlinePayment`. Before a new payment is opened, unanswered ones are looked up, so
  a lost answer is recorded and not charged again. `CAPTURED` marks money taken but not yet on the order; it is
  logged as an error and blocks further payments on that order until settled.
- **Nothing is taken** (execute is not called) when the order was cancelled or paid in the meantime.
- **The sandbox is refused in production**, as it would mark orders paid for nothing.

## Consequences

- Going live needs merchant credentials from bKash and `BKASH_BASE_URL`; the code stays the same.
- Delivery charges are set after ordering, so an order paid online can still have its delivery charge due.
- Refunds are made in bKash's merchant panel and recorded here by staff.
- There is no background job: a lost answer is found when the customer opens the payment again.
