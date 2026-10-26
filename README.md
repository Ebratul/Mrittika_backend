# Mrittika Catering Service — backend

API and admin services for [mrittikacateringservice.com](https://mrittikacateringservice.com), a bilingual
(বাংলা / English) catering business in Chattogram. It serves the public catalogue (dala packages for 2–10
persons, program menus, set menus) and the order flow, where the delivery charge is set by admin after the
order. It also runs the admin ERP that replaces the owner's Excel cash book, daily accounts and stock sheet.

The website lives in a separate repo, [Mrittika-Frontend](https://github.com/muhammadMilon/Mrittika-Frontend).
The two are linked only by `docs/api/openapi.json` ([ADR 0002](docs/adr/0002-two-repo-openapi-contract.md)).

## Stack

NestJS, TypeScript strict, PostgreSQL 16 with Prisma, Redis 7 with BullMQ, Swagger, Jest with Testcontainers.
Exact versions: [ADR 0001](docs/adr/0001-stack.md).

## Prerequisites

- Node.js 24 LTS (`nvm use` reads `.nvmrc`)
- pnpm 12 (`packageManager` in package.json; pnpm switches to it automatically)
- Docker with Compose, from Phase 2
- GitHub CLI (`gh`) for PRs

## Setup

The application is scaffolded in Phase 2. Until then the repo holds docs, tooling and CI only:

```bash
pnpm install        # also installs the git hooks
pnpm format:check
```

## Documentation

| File                                             | Contents                                                 |
| ------------------------------------------------ | -------------------------------------------------------- |
| [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)     | Full 15-phase plan, the source of truth                  |
| [docs/business-rules.md](docs/business-rules.md) | Domain rules, formulas, open questions                   |
| [docs/rbac.md](docs/rbac.md)                     | Roles and permission matrix                              |
| [docs/PROGRESS.md](docs/PROGRESS.md)             | Phase status and where the next session starts           |
| [docs/phases/](docs/phases/)                     | One plan per phase                                       |
| [docs/adr/](docs/adr/)                           | Architecture decisions                                   |
| [CONTRIBUTING.md](CONTRIBUTING.md)               | Branches, commits, PRs, running a phase with Claude Code |

## License

Proprietary. See [LICENSE](LICENSE).
