# 0007. Opaque, rotating refresh tokens

- Status: Accepted
- Date: 2026-10-27

## Context

Staff and customers stay signed in for days, but access tokens must be short-lived (15 / 30 minutes) and every
session must be revocable at once: logout, logout everywhere, password change, deactivation, blocking. Stolen
refresh tokens must be detectable. The options were a signed JWT refresh token (stateless) or a random opaque
value backed by a database row.

## Decision

- Refresh tokens are 32 random bytes (base64url) with no structure. The database stores only their sha256, plus
  subject (staff user or customer), `familyId`, absolute `expiresAt`, `revokedAt`, `replacedById`, IP and user
  agent (`RefreshToken`).
- Each sign-in starts a family with an absolute lifetime (`STAFF_REFRESH_TTL` 7 days, `CUSTOMER_REFRESH_TTL` 30
  days). Each refresh rotates: the old row is revoked and points at its successor, which keeps the family's
  expiry, so rotation never extends a session.
- A rotated token presented again more than 10 seconds later revokes the whole family and is audited. Inside 10
  seconds it only gets 401, to tolerate two tabs refreshing at the same moment.
- Access tokens are HS256 JWTs carrying `tokenVersion` (`tv`); the guard compares it with the account on every
  request, so revocation applies to access tokens too.
- `JWT_REFRESH_SECRET` and `JWT_REFRESH_TTL` are removed.

## Consequences

- Revocation, reuse detection and "sign out everywhere" are single queries; nothing in the token can leak or be
  forged.
- Every refresh is a database transaction, and every authenticated request loads the account by primary key.
  Both are cheap at this scale; a short Redis cache of the account can be added if needed.
- Expired and revoked rows accumulate; a cleanup job (Phase 6, with BullMQ) deletes rows past `expiresAt`.
