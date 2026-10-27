---
description: Commit, push and open a PR for the current phase branch, then wait for CI and report
argument-hint: [optional commit message]
---

Ship the current work.

1. Confirm the branch is not `main` and matches `<type>/phase-NN-<slug>` or `fix/<slug>`. If on `main`, stop.
2. Show `git status`. Stage only files that belong to this change; never stage `.env*` files other than
   `.env.example`.
3. Commit with a Conventional Commit message: use "$ARGUMENTS" if given, otherwise write one
   (`<type>(<scope>): <summary>`). Let the hooks run; never use `--no-verify`. If commitlint rejects the
   message, fix the message and commit again.
4. `git push -u origin HEAD`. Never force-push.
5. If no PR exists for the branch, `gh pr create --base main` with the title from the commit and a body that
   follows `.github/PULL_REQUEST_TEMPLATE.md`: phase, summary of changes, tests run, checklist ticked
   truthfully, links to the paired PR in the other repo if the API contract changed.
6. `gh pr checks --watch` and report each check's result. If a check fails, show the failing log lines
   (`gh run view --log-failed`) and stop; do not merge.
7. Remind which `docs/PROGRESS.md` and `CHANGELOG.md` updates are still needed, if any.
