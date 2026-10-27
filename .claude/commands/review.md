---
description: Run all available checks, then have code-reviewer review the diff and report findings by severity
---

Review the current branch before it ships.

1. Run each of these with `pnpm run --if-present <script>` and record the result: `lint`, `typecheck`, `test`,
   `test:e2e` (backend) or `e2e` (frontend), `build`, then `pnpm format:check`. For every script missing from `package.json`, say
   "skipped: not defined yet" rather than treating it as passed.
2. Collect `git status` and `git diff main...HEAD --stat`.
3. Delegate to the `code-reviewer` subagent. Give it the phase number, the path of `docs/phases/phase-NN.md` and
   the check results. It must not be an agent that wrote this code.
4. Report: a table of checks (pass / fail / skipped), then the reviewer's findings grouped as blocker, major,
   minor with file:line and the proposed fix.
5. Do not fix anything in this command. Ask which findings to fix if any blocker or major exists.
