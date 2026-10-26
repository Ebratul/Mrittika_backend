## Phase

Phase NN: <name>. Plan: `docs/phases/phase-NN.md`

## Summary

What changed and why, in a few lines. Link the paired PR in the other repo if the API contract changed.

## Screenshots

UI changes only: 375 px and 1440 px, `bn` and `en`.

## Tests

Commands run and results. New or changed tests.

## Checklist

- [ ] lint, typecheck, test, build pass locally (or are not defined yet)
- [ ] Behaviour matches `docs/business-rules.md`; no invented prices or menu items
- [ ] Tests cover the new behaviour
- [ ] i18n keys in bn and en (frontend) / Swagger updated and `docs/api/openapi.json` regenerated (backend)
- [ ] New dependencies recorded in `docs/adr/`
- [ ] `docs/PROGRESS.md` and `CHANGELOG.md` updated
- [ ] code-reviewer run; no open blocker or major findings
