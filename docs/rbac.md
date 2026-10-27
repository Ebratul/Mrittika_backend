# Roles and permissions

Staff authorisation is decided by **permissions**, granted to roles in one map:
`src/common/auth/permissions.ts` (`ROLE_PERMISSIONS`). The table below is that map; a unit test
(`src/common/auth/rbac-doc.spec.ts`) fails when they differ, and the e2e role matrix checks every admin route
against it (401 without a token, 403 for a role without the permission, 2xx/404 with it).

## Roles

| Role          | Who            | Scope                                                                                                                             |
| ------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN` | Owner          | Everything, including staff accounts, settings and the audit log                                                                  |
| `MANAGER`     | Shop manager   | Day-to-day operations: catalog, menus, content, orders, bookings, customers, riders, zones; reads payments, inventory and reports |
| `ACCOUNTANT`  | Accounts staff | Payments, purchases, expenses, inventory and reports (read and write); reads orders, bookings and customers                       |
| `KITCHEN`     | Kitchen staff  | Today's orders, inventory read, consumption and waste entry                                                                       |
| `RIDER`       | Delivery rider | Own assigned deliveries only (linked to a `Rider` row)                                                                            |

Customers are not staff. They sign in with an SMS code, get tokens with audience `customer`, and only reach
`/api/v1/customers/me/**` and the shared auth routes. A customer token on any staff route is rejected (401).

## Permission matrix

| Permission          | SUPER_ADMIN | MANAGER | ACCOUNTANT | KITCHEN | RIDER |
| ------------------- | :---------: | :-----: | :--------: | :-----: | :---: |
| `staff:manage`      |      ✓      |    —    |     —      |    —    |   —   |
| `settings:manage`   |      ✓      |    —    |     —      |    —    |   —   |
| `audit:read`        |      ✓      |    —    |     —      |    —    |   —   |
| `customers:read`    |      ✓      |    ✓    |     ✓      |    —    |   —   |
| `customers:write`   |      ✓      |    ✓    |     —      |    —    |   —   |
| `catalog:write`     |      ✓      |    ✓    |     —      |    —    |   —   |
| `menus:write`       |      ✓      |    ✓    |     —      |    —    |   —   |
| `content:write`     |      ✓      |    ✓    |     —      |    —    |   —   |
| `zones:write`       |      ✓      |    ✓    |     —      |    —    |   —   |
| `riders:write`      |      ✓      |    ✓    |     —      |    —    |   —   |
| `bookings:read`     |      ✓      |    ✓    |     ✓      |    —    |   —   |
| `bookings:write`    |      ✓      |    ✓    |     —      |    —    |   —   |
| `orders:read`       |      ✓      |    ✓    |     ✓      |    —    |   —   |
| `orders:write`      |      ✓      |    ✓    |     —      |    —    |   —   |
| `orders:read:today` |      ✓      |    ✓    |     ✓      |    ✓    |   —   |
| `orders:prepare`    |      ✓      |    ✓    |     —      |    ✓    |   —   |
| `deliveries:own`    |      ✓      |    —    |     —      |    —    |   ✓   |
| `payments:read`     |      ✓      |    ✓    |     ✓      |    —    |   —   |
| `payments:write`    |      ✓      |    —    |     ✓      |    —    |   —   |
| `purchases:write`   |      ✓      |    —    |     ✓      |    —    |   —   |
| `expenses:write`    |      ✓      |    —    |     ✓      |    —    |   —   |
| `inventory:read`    |      ✓      |    ✓    |     ✓      |    ✓    |   —   |
| `inventory:write`   |      ✓      |    —    |     ✓      |    —    |   —   |
| `stock:consume`     |      ✓      |    —    |     ✓      |    ✓    |   —   |
| `reports:read`      |      ✓      |    ✓    |     ✓      |    —    |   —   |
| `reports:write`     |      ✓      |    —    |     ✓      |    —    |   —   |

Routes in later phases attach to these permissions; a phase that needs a new one adds it to the map, this
table and the e2e matrix in the same PR.

## Rules that hold regardless of the matrix

- Every route needs a token unless it is marked public; staff routes reject customer tokens.
- Scoped roles are filtered in the query, not after loading. A RIDER asking for another rider's order gets 404,
  not 403, so order numbers cannot be probed. Role-level denial stays 403.
- Every mutating admin route writes `AuditLog` (actor, action, entity, before, after) with secrets stripped.
- Deactivating a user, changing their role or resetting their password ends their sessions immediately.
- At least one active `SUPER_ADMIN` always remains; nobody can deactivate their own account.
- Staff with a temporary password can only change it (and read `/auth/me`, sign out) until they do.

## Open

- [ ] Which staff member gets which role.
- [ ] KITCHEN may move orders CONFIRMED → PREPARING (`orders:prepare`, Phase 6) — assumption, confirm with
      owner.
- [ ] MANAGER reads inventory but has no `stock:consume` / `inventory:write`, so stock movements are entered by
      ACCOUNTANT (all) and KITCHEN (today's consumption and waste). The run plan listed MANAGER for all
      movements; confirm with owner before changing the map.
- [ ] Confirming a booking records its advance payment with `bookings:write` alone, so a MANAGER can record that
      one payment without `payments:write`. Confirm with owner, or require `payments:write` for confirm.
