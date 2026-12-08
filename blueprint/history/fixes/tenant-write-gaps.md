# Fix: Tenant and sandbox gaps left around the repairs

**Type:** Fix
**Status:** complete (2026-12-08)
**Fixes:** F-221

## The problem

- 122 revoked editors' writes on the schedule tables but kept the
  `admin_write_*` FOR ALL policies, so one broad grant would reopen F-197.
- A Test Sandbox clone strips each staff row's `user_id`, so internal QA
  staff, hidden in the real organization, showed in the clone.
- `validate_job_shift_override` copied the job's organization onto the row,
  so changing `job_id` moved a row to another organization past
  `refuse_org_id_change`.

## The fix

- Migration 166 drops the three `admin_write_*` policies and keeps an
  override's organization, refusing a job or shift from another one.
- `cloneOrgIntoSandbox` leaves out staff linked to an internal account.
- `supabase/AGENTS.md` says the post-reset `GRANT ALL` runs only as part of
  replaying the stream.
- Sessions moved into a sandbox before 123 have all expired, and deleting an
  account offboarded elsewhere unlinks it there by design.

## Verify

- `migration-166-tenant-write-gaps.integration.test.ts`
- `org-bound-references.integration.test.ts`
