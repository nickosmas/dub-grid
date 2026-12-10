# Fix: The email repair handles chains, swaps and a change mid-run

**Type:** Fix
**Status:** verified
**Branch:** `fix/linked-email-repair-edges`

## The problem

The daily repair (fix/email-repair-job) moves a linked staff record whose email
fell behind its sign-in. Three cases go wrong:

- **A change mid-run writes back the old address.** The repair reads sign-ins,
  then staff records. If someone confirms a new email between the two reads,
  trigger 022 moves their record without bumping its version, the repair still
  sees the old sign-in, and its version check passes, so it writes the old
  address back and logs it as a sync. The next run puts it right.
- **A chain of three raises a false alert.** Clashes are retried once. When A
  takes a new address, B takes A's old one and C takes B's old one, in an
  unlucky order C is reported to Super Admins although B frees its address a
  moment later.
- **A swap never resolves.** When two people exchange addresses each record
  holds the other's, so neither moves, both are reported once, and nobody can
  fix it: a joined person's email is theirs alone to change.

## The fix

All in `apps/web/src/features/employees/server/linked-email-repair.ts`, no
migration.

- Load staff records before sign-ins, and move a record only while it still
  holds the email it was read with, so a newer write by the trigger is never
  undone.
- Retry clashes until a pass moves nothing, so a chain of any length clears in
  one run.
- When the retries stall, follow which record holds each address. If that leads
  back to the starting record it's a swap or a longer cycle: park one record on
  `moving-<id>@dubgrid.invalid` and carry on. It can't be blank, since trigger
  023 refills a linked record's blank email from its sign-in, and `.invalid`
  never delivers and is nobody's sign-in. The record is logged with its
  original email, and if the run stops midway the next run moves it on.
- Alert only about a clash someone can act on: an address held by a record the
  repair isn't moving. A record waiting behind another moving record is not
  reported, since it clears when the one ahead of it does.

Must not break: the one alert per record and address, the audit row written
after the alert, sandboxes and closed organizations skipped, and the holder
record never changed when it isn't a linked record the repair is moving.

## Build steps

1. **Repair chains, swaps and a change mid-run.** Reorder the loads, add the
   email compare-and-set, the retry loop, cycle breaking and actionable-only
   alerts, with unit tests for each case.
   Done when: unit tests cover a chain of three (all move, no alert), a swap
   (both move, no alert, nothing left parked), a chain ending at a record nobody
   is moving (one alert, for the record at its front), and a record changed
   after loading (left alone); the existing tests pass.
2. **Prove a swap against the database.** Add a swap case to the integration
   test.
   Done when: two linked records in one organization that swapped sign-ins both
   end on their own sign-in after one run, with no alert.

## Verify

- `npx vitest run src/features/employees/server/linked-email-repair.test.ts`
  and `src/__tests__/linked-email-repair.integration.test.ts` from `apps/web`.
- `npm run type-check` and `npm run lint`.
