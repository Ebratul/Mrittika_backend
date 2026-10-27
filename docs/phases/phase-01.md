# Phase 1 — Bootstrap, docs, Claude Code setup

- Status: approved 2026-10-27, implemented on `chore/phase-01-bootstrap` in both repos
- Same file in both repos

## Context

Both repos are empty: one README each, clean `main`, correct remotes (`muhammadMilon/Mrittika-Backend`,
`muhammadMilon/Mrittika-Frontend`, both private, gh user `Ebratul` has push but not admin). Phase 1 puts the
same baseline into both repos so the 14 later phases run the same way: docs, CLAUDE.md, agents, commands,
tooling, hooks and CI that pass now (no app code yet). Source: `/storage/Mrittika/Mrittika Catering Service — 15-Phase Build Plan.md`
(763 lines, read in full). The plan file is copied, never moved, and nothing is written to `/storage/Mrittika` itself.

Decisions taken with you: **proprietary license** (`UNLICENSED`), **CodeQL committed but skipped while the repo is
private**, **commits authored by the existing global git identity**.

## Versions checked live (2026-10-27, `npm view` / nodejs.org / GitHub releases)

| Item                                                                       | Pin                                                                               | Note                                                                                                                                                                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node LTS                                                                   | 24.22.1 ("Krypton") in `.nvmrc`; `engines.node: ">=24.15.0 <25"`                  | Local is 24.15.0. v26 is Current, not yet LTS                                                                                                                                                         |
| pnpm                                                                       | `packageManager: pnpm@12.15.0`                                                    | Local pnpm is 11.24.0; it switches to the pinned version on its own (manage-package-manager-versions)                                                                                                 |
| prettier                                                                   | 3.9.10                                                                            |                                                                                                                                                                                                       |
| husky                                                                      | 9.1.7                                                                             |                                                                                                                                                                                                       |
| lint-staged                                                                | 17.6.0                                                                            |                                                                                                                                                                                                       |
| @commitlint/cli, config-conventional                                       | 21.2.4                                                                            |                                                                                                                                                                                                       |
| eslint / @eslint/js / typescript-eslint / eslint-config-prettier / globals | backend 10.13.0 / 10.0.1; frontend **9.39.5** / 9.39.5; 8.72.1 / 10.1.8 / 17.13.0 | Recorded and wired in config. **Installed in Phase 2/8**. Frontend stays on ESLint 9: `@next/eslint-plugin-next@16.4.3` peers `eslint@9.39.5` and the react, jsx-a11y and import plugins stop at `^9` |
| typescript                                                                 | **6.0.3** (not `latest` 7.0.2)                                                    | typescript-eslint 8.72 requires `<6.1.0`; @nestjs/cli 12 pins `~6.0.2`                                                                                                                                |
| prisma / @prisma/client                                                    | **7.10.1** (not `latest` 8.0.0-rc.27)                                             | Prisma's npm `latest` tag points at an RC; 7.10.1 is the newest stable                                                                                                                                |
| Actions                                                                    | checkout@v7, setup-node@v7, pnpm/action-setup@v6, codeql-action@v4                |                                                                                                                                                                                                       |
| ui-ux-pro-max-cli                                                          | 2.15.0 (via npx, no global install)                                               | Python 3.13.12 present (needed by skill scripts)                                                                                                                                                      |

The ADR tables also record the target stack versions (checked the same way):

- **Backend:** @nestjs/core 12.2.0, cli 12.0.10, config 12.0.1, swagger 12.0.4, jwt 12.0.3, throttler 6.7.1, bullmq (nest) 12.0.0; nestjs-zod 5.5.0, zod 4.6.7, argon2 0.45.1, bullmq 6.4.2, ioredis 6.0.0, cloudinary 2.11.0, exceljs 4.4.0, pdfkit 0.20.2, helmet 8.3.0, nestjs-pino 5.3.1, pino 10.4.0, jest 30.5.2, supertest 7.3.1, testcontainers + @testcontainers/postgresql 12.2.1, prisma-erd-generator 3.2.1, resend 6.34.1. Postgres 16 and Redis 7, as the plan specifies.
- **Frontend:** next and eslint-config-next 16.4.3, react/react-dom 19.3.1, tailwindcss + @tailwindcss/postcss 4.3.3, shadcn 4.22.1, motion 14.6.0, next-intl 4.14.9, @tanstack/react-query 5.105.0, @tanstack/react-table 9.3.1, openapi-typescript 7.13.0, openapi-fetch 0.17.0, react-hook-form 7.91.0, @hookform/resolvers 6.0.0, zustand 5.0.16, recharts 3.10.1, @phosphor-icons/react 2.1.10, vitest 5.0.5, @testing-library/react 16.3.3, @playwright/test 1.64.1, @axe-core/playwright 4.14.0.

Each ADR says these were checked on 2026-10-27 and get re-verified when installed in Phase 2/8.

## Files — identical in both repos (content tailored per repo)

- `docs/PROJECT_PLAN.md`: Verbatim copy of the plan plus the header line "Source of truth. Update when a decision changes; record why in docs/adr/." Path fixes: `backend/`→`Mrittika_backend/`, `frontend/`→`Mrittika_frontend/`, `/storage/Mrittika/backend`→`…/Mrittika_backend`, `cd backend && claude`, `--add-dir ../backend`→`../Mrittika_backend`, `../backend` in the Phase 8 api:sync step, the folder tree. Phase 1 branch `chore/bootstrap`→`chore/phase-01-bootstrap`. The dead `[embedded content: order lifecycle…]` line becomes a pointer to the state machine in business-rules.md
- `docs/business-rules.md`: Domain rules in plain English with Bangla terms and worked examples: dala variants 2/3/4/6/8/10; Program Menu tiers, per-head × guests, minGuests, booking flow; Set Menu; delivery charge after order (null → PENDING_CONFIRMATION → admin sets → CONFIRMED → notify); full order state machine and cancellation rule; payments CASH/BKASH/NAGAD/BANK, advance, partial, due = total − Σpayments; bilingual rules (nameBn required, nameEn optional, falls back to bn); Cash Book columns in order; Daily Accounts columns and Net formula; stock formula with the Chicken Roast example (13 + 160 − 63 = 110; 110 × 42.5 = ৳4,675); recurring Marketing 3000/Daily Cost 5050; open-questions checklist copied from §10. Unknown prices and menu items are marked OPEN, not invented
- `docs/PROGRESS.md`: Phase table (1 in progress, 2–15 not started) + "Next session starts here"
- `docs/adr/README.md`: ADR index + template
- `docs/adr/0001-stack.md`: Context / decision / consequences + version table for this repo, Node, pnpm, and why TypeScript and Prisma are held back
- `docs/adr/0002-two-repo-openapi-contract.md`: Why two repos; backend writes `docs/api/openapi.json` and a CI artifact; frontend `pnpm api:sync` reads `../Mrittika_backend/docs/api/openapi.json` (or an env path / CI artifact)
- `docs/phases/phase-01.md`: This approved plan + "Done when" checklist
- `README.md`: What it is, stack, prerequisites, "setup arrives in Phase 2" (backend) / "Phase 8" (frontend), links to docs
- `CONTRIBUTING.md`: Branches `<type>/phase-NN-<slug>`, Conventional Commits, squash merge, PR checklist, running a phase with Claude Code (`/phase NN` → `/review` → `/ship`)
- `CHANGELOG.md`: Keep a Changelog, `## [Unreleased]`
- `LICENSE`: Proprietary, all rights reserved; `"license": "UNLICENSED"` in package.json
- `.editorconfig`, `.gitignore`, `.env.example`, `.nvmrc`: `.gitignore` covers Node, `dist/`, `.next/`, `out/`, env files (keeps `.env.example`), coverage, `playwright-report/`, `test-results/`, `.DS_Store`, `*.tsbuildinfo`. `.env.example` lists only keys the plan names, with comments, no values
- `CLAUDE.md`: Plan §7.2 tailored to the repo, under 150 lines: product, stack, layout, coding/testing/i18n rules, API+security rules (backend) or design rules (frontend), definition of done, pnpm commands marked "(Phase 2)"/"(Phase 8)" where they don't exist yet
- `.claude/commands/phase.md`: `/phase NN`: read PROJECT_PLAN phase NN + PROGRESS + CLAUDE.md, plan, write `docs/phases/phase-NN.md`, stop for approval
- `.claude/commands/review.md`: Runs lint/typecheck/test/build with `--if-present`, says which were skipped, delegates to code-reviewer, lists findings by severity
- `.claude/commands/ship.md`: Make sure the work is on a branch, write a Conventional Commit, push, `gh pr create` with summary + checklist, `gh pr checks --watch`, report
- `.claude/settings.json`: Allow: `pnpm *`, read-only git, git add/commit/checkout/switch/push (no force), `gh pr *`, `gh run *`, plus `npx prisma *` (backend) or `npx next *`, `npx shadcn *` and the skill's `search.py` (frontend). Deny: `git push --force*`/`-f`, `rm -rf /`, `~`, `..` targets, `git reset --hard`, reading `.env` and `.env.local`/`.env.production`
- `package.json`: name, private, UNLICENSED, packageManager, engines; scripts `format`, `format:check`, `lint` (prints "lint: no TypeScript sources yet; ESLint is installed in Phase 2" — "Phase 8" in the frontend — and exits 0), `prepare: husky`; devDeps as pinned above
- `pnpm-workspace.yaml`: `saveExact: true`, so every `pnpm add` writes exact versions (pnpm 12 reads project settings from this file)
- `.prettierrc.json`, `.prettierignore`: Prettier config; ignore lockfile, build output, `docs/api/openapi.json`, `.claude/skills/` (vendored)
- `eslint.config.mjs`: Flat config ready for TS. Backend: `@eslint/js` + typescript-eslint strict and stylistic type-checked + prettier. Frontend: eslint-config-next core-web-vitals and typescript + typescript-eslint strictTypeChecked + prettier. Not installed and not run until Phase 2/8; the Nest/Next generated config gets merged into it then
- `commitlint.config.mjs`, `.lintstagedrc.json`, `.husky/pre-commit`, `.husky/commit-msg`: pre-commit runs `pnpm exec lint-staged` (`prettier --write --ignore-unknown`); commit-msg runs `pnpm exec commitlint --edit "$1"`
- `.github/workflows/ci.yml`: PR + push to main: checkout, pnpm/action-setup, setup-node from `.nvmrc` with pnpm cache, `pnpm install --frozen-lockfile`, `format:check`, then `pnpm run --if-present` lint/typecheck/test/build
- `.github/workflows/codeql.yml`: javascript-typescript, codeql-action@v4. The job runs only when the repository variable `CODE_SCANNING` is `true` or the repo is public; scheduled runs carry no repository payload, so a private-flag check alone would let the weekly run fail
- `.github/dependabot.yml`: npm + github-actions, weekly
- `.github/PULL_REQUEST_TEMPLATE.md`: Phase, summary, screenshots (UI), tests, checklist
- `.github/ISSUE_TEMPLATE/bug.yml`, `feature.yml`: Issue forms
- `.github/CODEOWNERS`: `* @muhammadMilon`

## Backend-only (`/storage/Mrittika/Mrittika_backend`)

- `docs/rbac.md`: draft matrix with roles SUPER_ADMIN, MANAGER, ACCOUNTANT, KITCHEN, RIDER × areas taken from the plan (ACCOUNTANT: accounts/inventory/reports read+write, orders read-only; RIDER: own assigned orders; KITCHEN: today's orders + consumption). Cells the plan doesn't decide are marked OPEN.
- `docs/api/.gitkeep`
- `.claude/agents/`: `nest-architect`, `api-tester` (Read/Write/Edit/Grep/Glob/Bash); `security-reviewer`, `code-reviewer` (Read/Grep/Glob/Bash, never edit); `docs-writer` (Read/Write/Edit/Grep/Glob). Each file has frontmatter with a "use when…" description, then responsibilities, files it owns, rules it enforces, and its output format.
- ci.yml: a commented `postgres:16` + `redis:7` services block marked "enable in Phase 2".
- `.env.example`: NODE_ENV, PORT, DATABASE_URL, REDIS_URL, JWT access/refresh secrets + TTLs (15m access), CORS_ORIGINS, CLOUDINARY__, MAIL (Resend/SMTP), SMS__ (provider OPEN), SUPER_ADMIN_* (Phase 3 seed).

## Frontend-only (`/storage/Mrittika/Mrittika_frontend`)

- `docs/DESIGN_SYSTEM.md`: §6.1 tokens, typography (Fraunces + Manrope for en, Tiro Bangla + Anek Bangla for bn, line-height 1.7 bn / 1.55 en, tabular-nums), spacing scale, motion rules (200–300 ms, reduced-motion), §6.4 key components, all of §6.3's "not AI-looking" rules, the admin surface rule.
- `.claude/agents/`: `ui-designer`, `nextjs-builder`, `e2e-tester` (full tools); `i18n-checker`, `a11y-perf-auditor`, `code-reviewer` (Read/Grep/Glob/Bash); `docs-writer`. ui-designer must run the ui-ux-pro-max skill and read DESIGN_SYSTEM.md before every screen, and must restyle any 21st.dev or kokonutui component to project tokens.
- **ui-ux-pro-max skill**: the README's recommended, project-local method is the CLI (`uipro init --ai claude`). It runs through npx so nothing is installed globally: `npx -y ui-ux-pro-max-cli@2.15.0 init --ai claude` from the repo root. Version 2.15.0 has no `--dry-run`, so it was first run in an empty scratch folder: it writes seven skills (ui-ux-pro-max plus banner-design, brand, design, design-system, slides, ui-styling). By the owner's decision only `ui-ux-pro-max` is kept (68 files); ADR 0001 records why. Check that `.claude/skills/ui-ux-pro-max/SKILL.md` exists and read it, then smoke-test with `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "catering restaurant bangla" --domain style`. The files get committed (vendored). If the download is blocked, I stop and give you the command.
- `.env.example`: NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_API_URL, API_URL (server-side), OPENAPI_SCHEMA_PATH (default `../Mrittika_backend/docs/api/openapi.json`), NEXT_PUBLIC_DEFAULT_LOCALE=bn.

## Commands, in order, per repo

```bash
git -C <repo> checkout -b chore/phase-01-bootstrap
# write files (docs → root files → CLAUDE.md → .claude → tooling → .github)
cd <repo> && pnpm add -D --save-exact prettier@3.9.10 husky@9.1.7 lint-staged@17.6.0 \
  @commitlint/cli@21.2.4 @commitlint/config-conventional@21.2.4   # pnpm install runs prepare → husky
# frontend only: npx -y ui-ux-pro-max-cli@2.15.0 init --ai claude, then remove the six extra skills
pnpm format && pnpm format:check
git status; tree -a -I 'node_modules|.git' -L 3
git add -A && git commit -m "bad message"          # must be rejected by commitlint
```

Then the review step: a fresh `code-reviewer` subagent per repo (read-only) checks the docs against the plan, leftover
`backend/`/`frontend/` paths (`grep -rnE '(^|[^_A-Za-z])(backend|frontend)/'`), files missing from your prompt, and
template-ish wording. I fix every blocker and major finding, then:

```bash
git commit -m "chore(repo): bootstrap docs, claude setup, tooling and ci (phase 1)"
git push -u origin chore/phase-01-bootstrap
gh pr create --base main --title "chore(repo): bootstrap docs, claude setup, tooling and ci (phase 1)" --body-file <tmp>
gh pr checks --watch
# update PROGRESS.md (Phase 1 done, PR link, next: Phase 2) and CHANGELOG.md
git commit -m "docs(progress): mark phase 1 done" && git push
ls -la /storage/Mrittika    # only the plan .md and the two repo folders
```

## Verification (the "Done when" checklist reported at the end)

- Both repos have CLAUDE.md, `.claude/agents/*`, `.claude/commands/*`, `.claude/settings.json`, all docs listed
- Backend has `docs/rbac.md`; frontend has `DESIGN_SYSTEM.md` and the skill's SKILL.md, readable and smoke-tested
- A commit with a bad message is rejected; the pre-commit hook formats staged files
- CI is green on both PRs; CodeQL shows "skipped" (private repo); Dependabot config is valid
- No `src/`, no Nest/Next scaffold; `/storage/Mrittika` holds only the plan file and the two repos
- PR links for both repos

Risks I'll watch: pnpm 11 → 12 switch (it worked: corepack fetched 12.15.0; `prepare` runs on a fresh install, not on `pnpm add`); `pnpm install --frozen-lockfile` in CI with pnpm 12; the skill CLI writing files outside
`.claude/skills/` (the dry-run shows this first, and I'll ask before accepting any extras).

## Done when

- [x] Both repos: CLAUDE.md, `.claude/agents/*`, `.claude/commands/*`, `.claude/settings.json`
- [x] Both repos: docs/PROJECT_PLAN.md (paths corrected), business-rules.md, PROGRESS.md, adr/0001, adr/0002,
      phases/phase-01.md
- [x] Backend: docs/rbac.md. Frontend: docs/DESIGN_SYSTEM.md and the ui-ux-pro-max skill installed
- [x] Husky, lint-staged and commitlint working (a bad commit message is rejected)
- [x] CI, CodeQL and Dependabot present; CI green on both PRs
- [x] No Nest or Next app scaffolded; nothing created directly in /storage/Mrittika
- [x] PR links recorded in docs/PROGRESS.md
