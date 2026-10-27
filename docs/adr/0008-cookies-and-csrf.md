# 0008. Refresh cookies and CSRF protection

- Status: Accepted
- Date: 2026-10-27

## Context

The website (Next.js) and the API live on different origins of the same site. Refresh tokens must survive page
reloads without being readable by JavaScript, and cookie-authenticated requests are exposed to cross-site
request forgery. The owner tests the shop with a customer account in the same browser that holds the admin.

## Decision

- Refresh tokens travel only in cookies: `HttpOnly`, `Secure` (mandatory in production), `SameSite=Lax`,
  `Path=/api/v1/auth`, optional `Domain` from `COOKIE_DOMAIN`. Access tokens are returned in the JSON body and sent
  as `Authorization: Bearer`.
- Two cookies, `mcs_rt` for staff and `mcs_crt` for customers, so the two sessions do not overwrite each other.
  `POST /auth/refresh` and `/auth/logout` take `{ "subject": "staff" | "customer" }` to pick one.
- Every route that reads or sets a refresh cookie requires `X-Requested-With: mcs` and an `Origin` (or `Referer`)
  in `CORS_ORIGINS`; otherwise 403 `CSRF_FAILED`. CORS stays an allowlist with credentials.

## Consequences

- A cross-site page can neither read the refresh token nor make the browser use it: SameSite=Lax keeps the
  cookie off cross-site POSTs, the custom header forces a preflight that only allowed origins pass, and the Origin
  check covers same-site subdomains and older browsers.
- The frontend must send `credentials: 'include'` and the header on those four routes, and keep access tokens in
  memory (not localStorage).
- Plain-http local development needs `COOKIE_SECURE=false`; production refuses it.
