# Feature: Added open shifts

**From build-plan:** feature 64b
**Status:** in progress

## Goal

A scheduler looking at a day in Day can say "this area needs more people than
are scheduled" and have that show as open shifts: added to the draft, published
with the period, then filled the same ways open shifts are filled today
(staffed by hand, by Auto-build, or by staff volunteering).

## Owner decisions (2026-12-06)

1. **What an added open shift means.**
   - **Recommended: the day needs N more people.** Adding 2 Day shifts for
     Supervisors in Assisted Living raises that day's staffing need there by 2.
     That shows as 2 open shifts and works like a coverage gap: as soon as
     anyone is scheduled into a Day shift as Supervisor there (by hand,
     Auto-build, or an approved volunteer) one open shift closes. If someone
     scheduled is removed, an open shift comes back, because the day still
     needs that many. Coverage %, Short shifts, Needs you, the Staffing check,
     Auto-build, volunteering and the phone all count it already, because they
     all read the day's need.
   - **Alternative: N separate slots.** Each added open shift is its own
     record, closed only when someone is staffed through that slot. Scheduling
     the same shift by hand in the grid would not close it, and each surface
     that knows call-off and coverage-gap open shifts needs a third kind. More
     work, and two ways to staff one shift that disagree.
2. **Taking one back.** Recommended: an added open shift nobody has filled can
   be removed from Day (Remove on its row), which goes into the draft like the
   add did. Day otherwise stays read only.
3. **Telling staff.** Recommended: no alert when added open shifts publish,
   the same as coverage gaps today; eligible staff see them on the Schedule
   and the phone's open shifts.

The owner chose the recommended answer to all three.

## Design reference

"Working today on web Home" canvas, board B3 (Schedule page, Day view):
https://claude.ai/artifact/GtQuqLbvm1FQ1UDcXEAJGf. Add open shifts beside each
area header, the popup (Shift segmented control, Job select, How many stepper
1-10, "Goes into the draft" note), and the blue dashed "Not published" rows.

## In scope

- A dated staffing need per area, shift, job and day: `day_staffing_needs`,
  with a published count and a draft count, migration 161.
- An RPC that adds N open shifts to the draft, and one that removes an added
  one, both checked on the server.
- Publish moves the draft count to published and counts it as a change;
  Discard drops it.
- The coverage engine takes dated needs: a day's required count for an area,
  shift and job is the larger of the weekly requirement and the dated need.
  This works even where there's no weekly requirement.
- Every place that computes coverage on web and the mobile API loads the needs
  (editors see draft counts, everyone else published counts).
- Day: Add open shifts on each area header for anyone with Edit shifts, on
  today and later days. The popup, then dashed "Not published" open-shift rows
  until publish. Remove on an added open shift nobody fills.
- Docs: coverage and open shifts, schedule grid (Day).

## Out of scope

- Adding open shifts from the Week, 2 Weeks or Month grid, or from the phone.
- Custom times on an added open shift (it runs at the shift's regular hours).
- Alerts, push or email for new open shifts.
- Changing call-off open shifts or weekly coverage requirements.
- Past days (finished; Correct this day stays the way to change one).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - Migration 161: `day_staffing_needs`** - table, RLS, the two
      RPCs, publish and discard, realtime. _Done when:_ a live-database test
      shows that an editor's add is a draft that staff can't read; publishing
      the period makes it readable and counts it in `change_count`; discard
      removes an unpublished one; a count outside 1-10, a past date, a shift
      or job from another organization, or a caller without Edit shifts is
      refused; a Gridmaster needs an active impersonation; the checksum is
      locked and `npm run db:migrations:check` passes.
      _Built as:_ the table is the service role's alone; editors and staff read
      it through `day_staffing_needs_in_range` (staff get published counts
      only), and `add_open_shifts` / `remove_added_open_shifts` are granted to
      signed-in callers and check Edit shifts themselves, since schedule
      writes are server only (122).
- [x] **Step 2 - The coverage engine reads dated needs** - `@dubgrid/schedule-core`
      `CoverageComputationInput.datedNeeds`. _Done when:_ unit tests show that
      a need above the weekly requirement raises `required`, one below leaves
      it, a need with no weekly requirement creates the gap, and scheduling
      someone closes one open shift.
- [x] **Step 3 - Web loads the needs** - `lib/db` reader, the Schedule page
      (every `computeCoverageGaps` / snapshot call there, and the "no
      requirements" guards), dashboard stats. _Done when:_ a need seeded
      locally shows as an open shift on the grid and in Day for an editor, and
      for staff only after publish; Coverage % and Short shifts include it.
      _Built as:_ reads and writes go through `/api/schedule/manage`
      (`fetchDayStaffingNeeds`, `addOpenShifts`, `removeAddedOpenShifts`) as
      the caller; the Schedule page, dashboard, publish banner, Schedule
      Builder and the count beside Dashboard all read the needs. Browser
      evidence is taken with step 5.
- [x] **Step 4 - The mobile API loads the needs** - `features/mobile/server/data.ts`
      and the mobile dashboard payload. _Done when:_ the mobile open shifts
      and dashboard coverage for a published need match web (API test).
- [x] **Step 5 - Add open shifts in Day** - the area-header button, the popup
      and the draft rows. _Done when:_ in the browser an editor adds 2 Day ·
      Supervisor open shifts to an area today and sees two dashed "Not
      published" rows; staff see nothing; publishing turns them into ordinary
      open-shift rows; past days and viewers without Edit shifts show no
      button; screenshots light and dark.
- [x] **Step 6 - Remove an added open shift** - Remove on an unfilled added
      row in Day, with a confirmation. _Done when:_ removing drafts the lower
      count, publishing removes it for staff, and a row that is a weekly
      coverage gap or a call-off has no Remove.
      _Verified (local data, 2026-12-07):_ an editor added 2 Evening open
      shifts to Skilled Nursing today and saw one dashed "Not published" row;
      the publish banner counted them; staff saw none and read no draft
      count; after publishing the row read "Open Evening Shift · 2 needed" and
      staff read the count; Remove took one back into the draft; a shift that
      has started isn't offered on today. Screenshots light and dark.
- [x] **Step 7 - Docs and the end-to-end check** - public docs, fingerprints,
      one Playwright spec (add, publish, staff volunteer, approve, open shift
      closes). _Done when:_ `docs:verify` and the spec pass.

## Files / areas

- `supabase/migrations/161_day_staffing_needs.sql`, `checksums.sha256`,
  a live-database test beside the existing migration tests
- `packages/schedule-core/src/coverage.ts` (+ test), `packages/db-types`
- `apps/web/src/lib/db/` (reader), `apps/web/src/app/(app)/schedule/SchedulePageClient.tsx`,
  `_lib/open-shifts.ts`, `_lib/day-timeline.ts`, `_components/DayTimeline.tsx`,
  a new `_components/AddOpenShiftsDialog.tsx`
- dashboard stats (web) and `apps/web/src/features/mobile/server/data.ts`
- `docs/features/coverage-open-shifts.mdx`, `docs/features/schedule-grid.mdx`,
  the accuracy manifest

## Data / contracts

Load-bearing (later features and the phone read it):

```sql
CREATE TABLE public.day_staffing_needs (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  org_id        UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  focus_area_id BIGINT NOT NULL,   -- org-bound FK, as migration 124
  shift_id      BIGINT NOT NULL,   -- org-bound FK
  job_id        BIGINT NOT NULL,   -- org-bound FK
  date          DATE NOT NULL,
  needed        INTEGER,           -- published head count; NULL = never published
  draft_needed  INTEGER,           -- NULL = no draft change; 0 = removal drafted
  created_by, updated_by, created_at, updated_at,
  UNIQUE (org_id, focus_area_id, shift_id, job_id, date),
  CHECK (needed IS NULL OR needed BETWEEN 0 AND 200),
  CHECK (draft_needed IS NULL OR draft_needed BETWEEN 0 AND 200)
);
```

- A need is an absolute head count for the day, not a delta. Adding N from
  Day sets `draft_needed = max(current need, scheduled now) + N`. The client
  sends what it sees as the current base, and the RPC takes the larger of that
  and the stored count, so two editors adding at once both count.
- Editors read `COALESCE(draft_needed, needed)`; everyone else reads `needed`,
  and RLS hides rows where `needed IS NULL`.
- Publish for a range: `needed = draft_needed, draft_needed = NULL`, delete
  rows left at 0, and add each row changed to `change_count`. Discard:
  `draft_needed = NULL`, delete rows where `needed IS NULL`.
- RPCs `add_open_shifts(p_focus_area_id, p_date, p_shift_id, p_job_id,
p_base, p_count)` and `remove_added_open_shifts(...)`: SECURITY INVOKER,
  `canEditShifts`, `p_count` 1-10, date from the organization's today on,
  and the shift and job must be an assignment offered in that area.
- `CoverageComputationInput.datedNeeds?: Array<{ focusAreaId; shiftId; jobId;
date: string; needed: number }>`. The day's required count is
  `max(weekly min_staff, needed)`.
- `GridOpenShift` gains `addedNeedId?: number` when an added need is behind a
  gap, which is what lets Day offer Remove and draw "Not published".

## Testing

- Live-database test (step 1): RLS, RPC guards, publish, discard,
  impersonation.
- Vitest: the coverage engine with dated needs (step 2); the Day model's
  added-open-shift rows (step 5); the mobile payload (step 4).
- Browser evidence for steps 3, 5 and 6, plus one Playwright spec (step 7).

## Notes for the AI

- Found while writing the end-to-end spec: offering to cover an open shift
  and approving the offer checked only weekly requirements, so 161 also makes
  both count a published need (`published_staffing_need`). Day lists every
  area to someone who can add open shifts, so an area nobody works can take
  one.
- **Migration stop:** production is at 160 (2026-12-07); confirm with `npm run db:migrations:inspect`. The release that carries 161 stops
  before merging into `main` and follows
  `internal/operations/production-migration-safety.md`; report it to the
  owner.
- Follow the private Broadcast realtime rule (migrations 140/141): one message
  per statement with no row data, on the drafts topic for draft changes and
  the organization topic on publish.
- Policies call helpers as `(SELECT ...)` (F-141).
- Always use the effective (sandbox-aware) org id.
- No em dashes; copy follows the B3 board ("Add open shifts", "Not published",
  "Goes into the draft and publishes with the schedule").
