# Roles and permissions (draft)

Draft from PROJECT_PLAN.md (§3.2, Phase 4, Phase 13–14). Phase 4 implements it with `@Roles()` and
`RolesGuard` and turns every row into an allowed/denied e2e test. Cells marked **OPEN** need the owner's call;
until decided they are treated as denied.

## Roles

| Role          | Who            | Scope                                                     |
| ------------- | -------------- | --------------------------------------------------------- |
| `SUPER_ADMIN` | Owner          | Everything, including staff accounts and settings         |
| `MANAGER`     | Shop manager   | Day-to-day operations: orders, bookings, catalog, content |
| `ACCOUNTANT`  | Accounts staff | Money and stock; reads orders but does not change them    |
| `KITCHEN`     | Kitchen staff  | Today's orders and consumption entry                      |
| `RIDER`       | Delivery rider | Own assigned orders only                                  |

Customers are not staff users. They authenticate by phone OTP and only see their own orders, addresses and
profile.

## Matrix

R = read, W = create/update/delete, — = no access. Only these entries come from the plan: ACCOUNTANT read and
write on accounts, inventory and reports with orders read-only; RIDER limited to own assigned orders; KITCHEN on
today's orders and consumption entry, without catalog edit; SUPER_ADMIN on everything. Every other cell is a
proposal to confirm with the owner.

| Area                                             | SUPER_ADMIN | MANAGER | ACCOUNTANT | KITCHEN                               | RIDER                             |
| ------------------------------------------------ | ----------- | ------- | ---------- | ------------------------------------- | --------------------------------- |
| Staff users, roles                               | RW          | —       | —          | —                                     | —                                 |
| Site settings, business profile                  | RW          | OPEN    | —          | —                                     | —                                 |
| Catalog: categories, products, variants, menus   | RW          | RW      | R          | — (plan: kitchen cannot edit catalog) | —                                 |
| Content: hero, gallery, pages, review moderation | RW          | RW      | —          | —                                     | —                                 |
| Orders: list, detail                             | RW          | RW      | R          | R (today only)                        | R (own assigned)                  |
| Orders: status change                            | RW          | RW      | —          | OPEN (e.g. CONFIRMED → PREPARING)     | own: OUT_FOR_DELIVERY → DELIVERED |
| Orders: set delivery charge, discount            | RW          | RW      | —          | —                                     | —                                 |
| Orders: assign rider                             | RW          | RW      | —          | —                                     | —                                 |
| Payments: record                                 | RW          | RW      | OPEN       | —                                     | own: collect cash                 |
| Payments: refund                                 | RW          | OPEN    | OPEN       | —                                     | —                                 |
| Event bookings                                   | RW          | RW      | R          | —                                     | —                                 |
| Customers                                        | RW          | RW      | R          | —                                     | own delivery contact only         |
| Delivery zones, riders                           | RW          | RW      | R          | —                                     | —                                 |
| Rider payouts                                    | RW          | OPEN    | RW         | —                                     | R (own)                           |
| Inventory items, stock statement                 | RW          | OPEN    | RW         | R                                     | —                                 |
| Consumption / waste entry                        | RW          | OPEN    | RW         | W (today)                             | —                                 |
| Purchases, suppliers, creditor ledger            | RW          | OPEN    | RW         | —                                     | —                                 |
| Expenses, recurring expenses                     | RW          | OPEN    | RW         | —                                     | —                                 |
| Reports: cash book, daily accounts, P&L, exports | RW          | OPEN    | RW         | —                                     | —                                 |
| Audit log                                        | R           | OPEN    | —          | —                                     | —                                 |

## Rules that hold regardless of the matrix

- Every mutating admin route writes `AuditLog` (actor, action, entity, before, after).
- Scoped roles are filtered in the query, not after loading. Proposed: a RIDER request for another rider's order
  returns 404 rather than 403, so order numbers cannot be probed. Role-level denial stays 403.
- Price, delivery charge and payment changes are always audited, whoever makes them.
- A deactivated user's refresh tokens are revoked immediately.

## Open

- [ ] MANAGER access to money and stock areas.
- [ ] Whether KITCHEN moves orders to PREPARING.
- [ ] Who may record and refund payments besides SUPER_ADMIN and MANAGER.
- [ ] Which staff member gets which role (PROJECT_PLAN.md §10).
