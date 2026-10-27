---
description: Plan a build phase - read the plan, progress and rules, write docs/phases/phase-NN.md, then stop for approval
argument-hint: <phase number, e.g. 04>
---

Plan phase $ARGUMENTS of the Mrittika build. Do not write application code in this command.

1. Read `CLAUDE.md`, `docs/PROGRESS.md` (including "Next session starts here") and the section
   "Phase $ARGUMENTS" of `docs/PROJECT_PLAN.md` §8, plus `docs/business-rules.md` and any ADR the phase touches.
2. Check that every earlier phase this one depends on is marked done in `docs/PROGRESS.md`. If not, stop and say
   which.
3. Check the current state: `git status`, current branch, `package.json` scripts, and the files the phase builds on.
4. List open questions from `docs/business-rules.md` §5 that block this phase. Ask about them instead of guessing.
5. Write `docs/phases/phase-NN.md` (two-digit NN) with: goal, scope and non-goals, files to create or change,
   endpoints or routes, data and migration changes, subagents to use, test list, risks, versions to check with
   `npm view`, the branch name `<type>/phase-NN-<slug>`, and the phase's "Done when" list as checkboxes.
6. Stop and ask for approval. Do not start implementing until the plan is approved.
