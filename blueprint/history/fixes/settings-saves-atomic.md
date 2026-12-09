# Fix: Settings saves apply whole or not at all

**Type:** Fix
**Status:** complete (2026-12-09)
**Fixes:** F-272

## The problem

Settings saves that change more than one row ran as separate statements. A
failure part way left the organization half-changed: a coverage option with
no requirements, a job created twice on retry, a focus area whose shifts were
archived while it stayed active, or a list partly saved.

## The fix

- Migration 168 adds four functions, each one transaction:
  `replace_coverage_requirements`, `archive_focus_area`,
  `save_job_definition` (the job and its overrides) and `save_named_settings`
  (certifications, roles and departments, with a department's unreferenced
  focus areas).
- They are granted to the server role alone and refuse any other caller, so
  a broad grant can't reopen them.
- The settings route authorizes as before, then makes one call per save.

## Verify

- `migration-168-atomic-settings-saves.integration.test.ts` runs each refusal
  case against the local database and checks nothing changed.
- `route.test.ts` and `named-settings.test.ts` cover the calls and the list
  plan.
