# Architecture decision records

One file per decision, numbered, never renumbered. A changed decision gets a new ADR that supersedes the old
one; the old one stays with its status updated. Any new dependency is recorded here before it is added.

| #                                            | Title                                             | Status   |
| -------------------------------------------- | ------------------------------------------------- | -------- |
| [0001](0001-stack.md)                        | Stack and pinned versions for this repo           | Accepted |
| [0002](0002-two-repo-openapi-contract.md)    | Two repositories linked by an OpenAPI contract    | Accepted |
| [0003](0003-uuidv7-ids.md)                   | UUIDv7 primary keys                               | Accepted |
| [0004](0004-decimal-money-and-quantities.md) | Decimal for money and stock quantities            | Accepted |
| [0005](0005-soft-delete.md)                  | Soft delete through a Prisma client extension     | Accepted |
| [0006](0006-domain-decisions-phase-3.md)     | Domain decisions accepted after the schema review | Accepted |
| [0007](0007-opaque-refresh-tokens.md)        | Opaque, rotating refresh tokens                   | Accepted |
| [0008](0008-cookies-and-csrf.md)             | Refresh cookies and CSRF protection               | Accepted |
| [0009](0009-self-hosted-media-storage.md)    | Self-hosted media storage (MinIO / S3)            | Accepted |
| [0010](0010-pdf-documents-with-chromium.md)  | PDF documents through headless Chromium           | Accepted |
| [0011](0011-chat-assistant-service.md)       | Chat assistant as a separate Python service       | Accepted |
| [0012](0012-bkash-online-payment.md)         | bKash online payment                              | Accepted |

## Template

```markdown
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD

## Context

What forces the decision: requirements, constraints, what was tried.

## Decision

What we do, stated so it can be checked in code review.

## Consequences

What becomes easier, what becomes harder, what we must watch.
```
