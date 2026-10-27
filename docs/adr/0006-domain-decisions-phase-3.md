# 0006. Domain decisions accepted after the schema review

- Status: Accepted
- Date: 2026-10-27

## Context

The Phase 3 schema made several choices that were still open in `docs/business-rules.md`. The owner accepted
them before Phase 4. They shape services in Phases 4–7, so they are recorded together here.

## Decision

1. **Refunds are negative payments.** A refund is a `Payment` row with a negative `amount` and `refundOfId`
   pointing at the original payment (check `Payment_amount_sign_check`). `paid = Σ amount` nets refunds; the
   service rejects a refund larger than what remains of the original payment. `paymentStatus` becomes
   `REFUNDED` when the net paid amount returns to zero after a payment.
2. **Six order states.** PENDING_CONFIRMATION, CONFIRMED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED.
   Any state before DELIVERED, OUT_FOR_DELIVERY included, may move to CANCELLED, and a cancellation always
   needs a reason (check `Order_cancelReason_check`). DELIVERED is final.
3. **Set menus are priced per person.** `lineTotal = pricePerPerson × qty`, `qty ≥ minQty`.
4. **One program menu per tier.** `ProgramMenu.tier` is unique; a fourth offering would be a new tier value.
5. **Canonical phone numbers.** Stored as `01[3-9]XXXXXXXX` (checks on Customer, Order.contactPhone, Rider and
   OtpCode). Input is normalised first by one shared function: Bangla digits to ASCII, separators (space, dash,
   dot, brackets) removed, a leading `+880` / `880` replaced by `0`. Anything that does not then match is
   rejected with `VALIDATION_FAILED`.
6. **Open-ended string columns, closed sets in code.** `AuditLog.action`, `AuditLog.entity`,
   `Notification.template`, `Page.slug` and `SiteSetting.key` stay strings in the database, because each phase
   adds values. The code validates them against typed constants (`as const` objects with a derived union type),
   so a typo fails to compile and an unknown value from a request fails validation.

## Consequences

- Reports sum payments without special cases for refunds; refund rules live in the payments service.
- The order state machine (Phase 6) has one cancellation rule for every pre-delivery state.
- The phone normaliser is used by DTO schemas everywhere a phone is accepted; the database checks catch any path
  that skips it.
- Adding an audit action or notification template is a code change, not a migration.
