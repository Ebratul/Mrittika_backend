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

## Phase workflow

The build runs in the 15 phases listed in `docs/PROGRESS.md`; requirements are in `docs/SRS.md`.

1. **Plan.** Write the phase plan: goal, scope and non-goals, endpoints or screens, data changes, tests, risks
   and a "Done when" list. Get it approved before writing code.
2. **Build** on the phase branch `<type>/phase-NN-<slug>`.
3. **Review.** Run `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build`, then have someone
   who did not write the code review the diff, plus a security review for auth, money and personal data. Fix
   blockers and majors before opening the PR.
4. **Ship.** Push, open the PR with what changed, why and how it was verified, and wait for CI.
5. Update `docs/PROGRESS.md` ("Next session starts here") so the next phase starts from the right state.

A phase is not done until every item in its "Done when" list is checked.
