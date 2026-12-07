# Feature: Shift keys and per-shift changes

**From build-plan:** features 65a and 65b, with 65c's web Home card
**Status:** complete

## Goal

Every worked shift keeps one lasting key, from the first save through edits,
publish, discard, requests and approvals. That is the identity 65b records
changes against, so "which shift changed" stops being a guess. Today the
owner's pickup beside their own Evening Shift was tagged on both shifts,
because a day's shifts are rewritten on every save and told apart only by
their slot or their shift and job.

## Owner decisions (2026-12-07)

- Shifts get a lasting identity rather than being paired when a change is
  recorded, and item 65 goes before 64b (parked in
  `blueprint/context/parked/64b-added-open-shifts.md`).
- Changes belong to the shift they changed; days stay the unit where people
  read days (What changed, alerts, email). That is 65b and 65c; 65a only lays
  the identity.

## In scope

- `schedule_cell_segments.shift_key UUID NOT NULL`, backfilled, unique per
  snapshot.
- Keys are assigned in the one function every cell save goes through, so
  every writer (editor, drag, paste, Auto-build, recurring fills, import, bulk
  delete, corrections, leaving the grid, staffing an open shift) gets them
  without changing.
- Publish copies the draft's keys; a draft started from the published day
  inherits them; Discard leaves the published keys alone.
- Requests store the key of the shift they're about, and approvals find the
  shift by key and move it, key and all, to whoever takes it.
- Editors that change one shift send its key: the shift panel's save and
  `move_shift`.
- The payload and the cell state JSON carry `shiftKey`, and the TypeScript
  types and contracts with them.
- `alignSegmentsToBefore` pairs by key first, falling back to today's rule
  only for data with no keys.

## Out of scope

- Recording changes per shift, splitting history, and the server returning
  per-shift changes (65b).
- Any surface changing what it shows: Home, grid chips, Publish History,
  alerts, mobile (65c). After 65a they read the same, with pairing that no
  longer guesses where keys exist.
- Schedule notes moving from (shift, job) to the key. Worth doing later; not
  needed for the tag.
- Recurring shifts (`recurring_shifts`) are templates, not shifts; they get no
  key. A shift a recurring fill writes gets one like any other.
- Correct this day stays a day-level record.

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

**Before step 1:** `fix/cell-shift-order` (another session's migration 158,
which sorts a day's shifts by start time inside `sync_schedule_cell_snapshot`)
must be merged into `dev`, because 159 replaces the same function and must
keep its sort. Cut `feature/65a-shift-keys` from `origin/dev` after it lands.
If it hasn't landed, stop and report rather than building on an older body.

- [x] **Step 1 - Migration 159: the key and where it's assigned.**
      `shift_key` on `schedule_cell_segments` (backfilled, then NOT NULL,
      UNIQUE (snapshot_id, shift_key)). `sync_schedule_cell_snapshot` (158's
      body, sort kept, keys sorted with their shifts) and
      `write_schedule_cell_snapshot_internal` take `p_shift_keys UUID[]`; a
      segment without one inherits from the cell's reference segments (the
      snapshot being replaced, else the published one when a draft starts):
      exact match on shift, job, mentored and times, then shift and job, then
      the same position, else a new key. The backfill pairs each cell's draft
      with its published copy by the same rule, so both share keys.
      _Done when:_ a live-database test shows a key survives a time edit, a
      job edit, a draft started from the published day, publish and discard;
      editing one of two shifts keeps both keys; and a day saved by a writer
      that sends no keys (a recurring fill) keeps the keys of the shifts it
      kept.
- [x] **Step 2 - Migration 159: keys from outside are guarded.** A new
      `write_schedule_cell_snapshot_with_keys` (148's arguments plus
      `p_shift_keys`) refuses a key that isn't already on this person's day,
      stages the rest for that one save, and calls the unchanged
      `write_schedule_cell_snapshot`. No existing function changes its
      signature or return type, because live tests replay older migrations
      that define them (a changed signature would leave two overloads). The
      payload and the stored change states gain keys in 65b, where their
      writers change anyway; reads select `shift_key` from the segments.
      _Done when:_ the live test refuses another person's key and a made-up
      key; `npm run db:migrations:check` passes.
- [x] **Step 3 - Migration 159: publish, requests and approvals carry keys.**
      Publish keeps keys because a published write inherits from the draft
      first. `shift_requests` gains `requester_shift_key` and
      `target_shift_key` (null for older requests), filled by a trigger from
      the published shift the request's state names (exact: two shifts on a
      day can't share times), and an open pickup copies its call-off's key.
      `resolve_shift_request_checked` (145) reads the keys before the
      approval and, after it, gives the shift that arrived on each day the
      key it left with; the giver keeps the keys of the shifts they keep.
      The 135 and 157 functions are unchanged.
      _Done when:_ the live test shows the owner's case: a published Evening
      Shift, then a Day Shift picked up and approved, leaves the Evening's key
      unchanged and gives the Day Shift the giver's key; a swap moves each
      key to the other person; a call-off on one of two shifts keeps the
      other's key; an older request with no key still resolves.
- [x] **Step 4 - The shared model carries keys.** `shiftKey` on
      `ShiftJobSegment` (web types), `scheduleCellStateSchema`
      (`packages/contracts`), the generated `packages/db-types`, and every
      payload mapper that builds segments from the arrays (web `lib/db`, the
      mobile data access). `alignSegmentsToBefore`
      (`packages/schedule-core/src/segment-alignment.ts`) pairs by key first.
      _Done when:_ unit tests show key-first pairing (two shifts with the same
      shift and job, one edited, pair correctly by key where the old rule
      couldn't) and keyless data still pairs as before; `npm run type-check`
      passes.
- [x] **Step 5 - Editors send the key of the shift they change.** The shift
      panel's inputs carry each pill's key and the schedule manage route
      saves through `write_schedule_cell_snapshot_with_keys`; a stale key
      reads "Someone else just changed this day" (409). `move_shift` is left
      alone: moving a shift to someone else's day is a removal and an
      addition, and inheritance keys both days correctly.
      _Done when:_ in the browser, on a day with two shifts, changing the
      Evening's job in the panel and saving keeps both keys (read back from
      the payload), and adding a second shift to a one-shift day keeps the
      first's key; no console errors.

### 65b - Per-shift change records (shipped in the same pull request)

65a and 65b touch the same files, and 158 (another session's "a day's shifts
are stored in time order", which 159 builds on) had no pull request, so all
three ship together. The web Home card from 65c rides along because it is
the owner's reported bug.

- [x] **Step 6 - Migration 160: one record per shift.** Publish (154),
      leaving the grid (116) and approvals (145's `shift_request_cell_states`)
      stamp each shift's key into the day's before and after while the
      snapshots still hold them. A trigger on `schedule_publish_changes` and
      `shift_request_changes` splits every recorded day into
      `schedule_shift_changes`: one row per shift or absence added, removed or
      changed, keyed by the shift, with the item before and after, and for an
      approval the part the shift played (`given`, `taken`, `called_off`).
      History is keyed newest first from the live keys, then split. The table
      is server-only and its references are org-bound (124).
      _Done when:_ the live test shows the owner's case records one added row
      for the picked-up key and nothing for the evening; a publish editing
      one of two shifts records one changed row; a call-off of one of two
      shifts records that shift as called off; a note records nothing; a day
      recorded before 160 is keyed continuously with the live keys.
- [x] **Step 7 - The server reads changes per shift.** `ShiftChangeRecord`
      and `foldShiftChangeRecords` (`@dubgrid/schedule-core`); the recent
      changes and Publish History routes embed `shift_changes`;
      `toPublishChanges` maps them, `mergeCellPublishChanges` folds them by
      key, and hidden details drop each record's "before".
      _Done when:_ unit tests fold a shift across publishes, drop one that
      ends where it started, and keep a picked-up shift's part.
- [x] **Step 8 - The web Home card tags only the shift a request moved.**
      `approvedShiftOutcomes` reads each record's part; the card stamps the
      tag on the shift with that key (Picked up green, Given away and Called
      off red, Swapped amber) and leaves the day's other shift alone.
      _Done when:_ unit tests show a pickup beside an existing shift tags only
      it; in the browser, the owner's day shows Picked up on the Day Shift
      only.

## Files / areas

- `supabase/migrations/159_shift_keys.sql`, `checksums.sha256`, and a
  live-database test beside the existing migration tests
  (`159-shift-keys.integration.test.ts`)
- `packages/schedule-core/src/segment-alignment.ts` (+ test),
  `packages/contracts/src/schedule.ts`, `packages/db-types`
- `apps/web/src/types/index.ts`, `apps/web/src/lib/db/shifts.ts`,
  `apps/web/src/app/api/schedule/manage/route.ts`, the shift panel's save
  path, `packages/data-access/src/mobile.ts` (payload mapping only)

## Data / contracts

Load-bearing (65b and 65c build on it):

```sql
ALTER TABLE public.schedule_cell_segments
  ADD COLUMN shift_key UUID;            -- backfilled, then NOT NULL
-- UNIQUE (snapshot_id, shift_key)

ALTER TABLE public.shift_requests
  ADD COLUMN requester_shift_key UUID,  -- NULL for requests made before 159
  ADD COLUMN target_shift_key UUID;
```

- A key is a shift's identity for as long as the shift exists, on whoever's
  day it sits. Draft and published copies of a shift share it. A key is never
  reused for a different shift.
- Inheritance (in this order, each segment claimed once): exact shift, job,
  mentored and times; then shift and job; then the same position; else
  `gen_random_uuid()`.
- `write_schedule_cell_snapshot_with_keys(<148's arguments>, p_shift_keys
UUID[] DEFAULT NULL)`: an element may be NULL (new or unknown shift). A
  non-null element must be on this person's day already; otherwise it raises
  `22023` "That shift isn't on this day", which the manage route answers as
  409 `SHIFT_CHANGED`. Keys reach the save through the transaction-local
  setting `dubgrid.cell_shift_keys`, used by the next save of that day alone.
- Reads select `shift_key` from `schedule_cell_segments`; the payload
  function is unchanged.
- `scheduleCellStateSchema` segments: `shiftKey` optional and nullable, so
  states stored before 159 still parse.
- `ShiftJobSegment.shiftKey?: string | null`.

## Verification (2026-12-07)

- Live-database tests: `migration-159-shift-keys` (9) and
  `migration-160-shift-changes-per-shift` (5), each run with and without the
  migrations already applied; `migration-154`, `org-isolation` and
  `org-bound-references` updated for the new function and table.
- Vitest: key-first pairing, the Before/After builder, the per-shift fold,
  `approvedShiftOutcomes` and the Home card; full web, mobile and package
  suites through the pre-push gate.
- Browser (local, worktree dev server): the editor's save keeps both keys
  through a job edit and answers a stale key with 409; the owner's day
  (Evening already theirs, Day Shift picked up and approved) shows Picked up
  on the Day Shift alone, green, on the card and the week row.

## Testing

- Live-database test (steps 1-3): inheritance, the guard, publish, discard,
  the request cases above, the backfill pairing draft and published.
- Vitest (step 4): key-first alignment and the keyless fallback.
- Browser evidence (step 5), with keys read back from the payload.

## Notes for the AI

- **Migration stop:** production is at 156; 157 and 158 are on `dev` (or will
  be) and unreleased. The release carrying 159 stops before merging into
  `main`, follows `internal/operations/production-migration-safety.md`, and
  rehearses the backfill on scratch; report it to the owner.
- Every function replaced in 159 starts from its latest body (158 for
  `sync_schedule_cell_snapshot`, 148, 154, 157, 135/145 for the request
  functions) and changes only what the step says; a later migration redefining
  one of them must be checked before writing.
- A replaced function is shown for review as a diff against its previous
  body (`git diff --no-index` of the two extracted bodies), never as the whole
  body; `resolve_shift_request_unchecked` alone runs to about 1,000 lines.
- The schedule notes trigger (`trigger_schedule_notes_follow_snapshots`) and
  the schedulable-employee trigger fire on snapshot writes; the backfill must
  handle them as 092 and 158 did.
- Policies call helpers as `(SELECT ...)` (F-141). Always use the effective
  (sandbox-aware) org id. No em dashes.
- Work in a worktree off `origin/dev` (AGENTS.md); several sessions share
  this checkout.
