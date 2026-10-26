# Contributing

The same rules apply in the backend and frontend repos.

## Branches

- `main` is meant to be protected with CI required and one approving review. The repository owner sets that up
  in GitHub's branch settings; until then the rule is followed by hand. The `code-reviewer` report goes in the
  PR description but does not count as the approval. Never push to `main` directly, never force-push it.
- One branch per phase or fix: `<type>/phase-NN-<slug>`, e.g. `feat/phase-04-auth`,
  `chore/phase-01-bootstrap`. Fixes outside a phase: `fix/<slug>`.
- PRs are squash-merged; the squash title is a Conventional Commit.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), checked by commitlint in the
`commit-msg` hook:

```
<type>(<scope>): <summary in imperative, lower case, no period>
```

Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `build`, `perf`, `style`, `revert`. Scope is the
module or area (`orders`, `catalog`, `cash-book`, `i18n`, `repo`). A breaking API change adds `!` and a
`BREAKING CHANGE:` footer.

The `pre-commit` hook runs Prettier on staged files. Do not bypass hooks with `--no-verify`.

## Pull requests

The template in `.github/PULL_REQUEST_TEMPLATE.md` is required. Before opening:

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass locally (whichever exist yet)
- [ ] New behaviour has tests; business rules match `docs/business-rules.md`
- [ ] Every user-facing string is in both `bn` and `en` (frontend); every endpoint is in Swagger (backend)
- [ ] New dependencies are recorded in `docs/adr/`
- [ ] `docs/PROGRESS.md` and `CHANGELOG.md` are updated
- [ ] Contract changes: `docs/api/openapi.json` regenerated, and the paired PR in the other repo linked

## Running a phase with Claude Code

Start Claude Code inside the repo the phase belongs to (`cd Mrittika_backend && claude` or
`cd Mrittika_frontend && claude`). Phases that touch both run from the frontend with
`claude --add-dir ../Mrittika_backend`.

1. `/phase NN`: reads the phase from `docs/PROJECT_PLAN.md`, `docs/PROGRESS.md` and `CLAUDE.md`, writes
   `docs/phases/phase-NN.md`, and waits for approval.
2. Implement on the phase branch, delegating to the subagents in `.claude/agents/`.
3. `/review`: runs the checks, then a fresh `code-reviewer` reviews the diff. Fix blockers and majors.
4. `/ship`: commits, pushes, opens the PR and waits for CI.
5. Start the next phase in a new session; it begins from "Next session starts here" in `docs/PROGRESS.md`.

A phase is not done until its "Done when" list in `docs/phases/phase-NN.md` is fully checked.
