# Feature: Every surface reads per shift

**From build-plan:** feature 65c
**Status:** complete

## Goal

65a and 65b gave every shift a lasting key and recorded changes per shift,
and the web Home already reads them. The rest of the app still guesses which
of a day's shifts changed by matching shift and job, and colors an approved
request by the day's kind, so a pickup beside a kept shift reads as an amber
"changed" day on the grid. After 65c every surface pairs shifts by key and
reads an approval from its per-shift records.

## Owner decisions

- A change belongs to the shift it changed; days stay the unit where people
  read days (What changed, alerts and email) (owner, 2026-12-07).
- The grid's approval chip stays one per day, its color what happened to the
  day (item 57, owner 2026-11-14). 65c keeps that rule and fixes what the day
  is computed from: a day that gained a shift is green.

## In scope

- One day-level outcome built from the per-shift records, shared by the web
  Home week (already), the Schedule grid's approval chip and hover card, and
  the shift panel.
- The grid's per-shift change tags and the "shifts added to a published
  day" count pair by key.
- The mobile API carries each segment's key, and the app's change chips pair
  by key.
- Docs and one Playwright check of the owner's case.

## Out of scope

- Publish History, the activity summary and alerts or email keep counting and
  listing days (owner rule: days where people read days). Their Before and
  After inside a day already pair by key, through the stored keyed states.
- Schedule notes keyed by shift (still shift and job, item 42).

## Build loop

Build one step at a time, never the whole feature at once.

1. Plan mode lays out the step before any code.
2. The AI implements just that step.
3. It shows the diff (not full files); you read it and understand it.
4. You approve, then choose whether to commit a checkpoint or roll straight on.
   Checkpoints are optional; `/complete` makes the real feature-level commit at the end.

Never accept a step you haven't read. If a diff is too big to review, the step was too big, so split it.

## Build steps

- [x] **Step 1 - One day outcome from the shifts.** `approvedDayOutcome` in
      `apps/web/src/lib/approved-request-outcome.ts` (the Home week's rule:
      the day reads as its shifts did, or the day's own outcome without
      per-shift records); the Home week, the grid's `approvalOutcome` in
      `SchedulePageClient.tsx` and the shift panel use it.
      _Done when:_ unit tests show a pickup beside a kept shift reads
      "Picked up", green, and a swap reads "Swapped".
- [x] **Step 2 - Grid pills pair by key.** `buildShiftDiffDescriptors`
      (`lib/shift-diff-badges.ts`) and `countShiftsAddedToPublishedCell`
      (`lib/draft-utils.ts`) take each side's shift keys and pass them to
      `alignSegmentsToBefore` as identity.
      _Done when:_ unit tests show a day whose two shifts both changed shift
      and job pairs each pill with its own earlier self, and keyless input
      pairs as before.
- [x] **Step 3 - The phone pairs by key.** The mobile schedule segment
      contract (`packages/contracts/src/mobile.ts`) carries `shiftKey`; the
      server mapping (`features/mobile/server/data.ts`) fills it, including
      the previous presentation; `getScheduleEntrySegmentChange` pairs by it.
      _Done when:_ unit tests show the mobile chip of a kept shift beside a
      picked-up one is no change.
- [x] **Step 4 - Docs and the end-to-end check.** Public docs say the
      approval tag is the shift's (Home) and the day's color follows its
      shifts (grid); fingerprints; one Playwright spec: a person with an
      Evening Shift picks up a Day Shift, a manager approves it, and Home tags
      only the Day Shift.
      _Done when:_ `docs:check` and the spec pass.

## Files / areas

- `apps/web/src/lib/approved-request-outcome.ts` (+ test),
  `components/dashboard/UserDashboard.tsx`, `app/(app)/schedule/SchedulePageClient.tsx`,
  `components/ShiftEditPanel.tsx`
- `apps/web/src/lib/shift-diff-badges.ts`, `lib/draft-utils.ts` (+ tests),
  `components/ScheduleGrid.tsx` (passing keys)
- `packages/contracts/src/mobile.ts`, `apps/web/src/features/mobile/server/data.ts`,
  `apps/mobile/src/features/schedule/lib/scheduleScreenChips.ts` (+ tests)
- `docs/features/dashboard.mdx`, `docs/features/draft-publish.mdx`,
  `apps/web/e2e/` (one spec)

## Data / contracts

- `approvedDayOutcome(change) -> { label, kind, title } | null`.
- Mobile schedule segments gain `shiftKey?: string | null` (optional, so an
  older app or server still parses).

## Verification (2026-12-07)

- Vitest: `approved-request-outcome` (day outcome), `shift-diff-badges`
  (key-first pills, keyless unchanged), the grid helpers, mobile
  `scheduleScreenChips` (key-first, a kept shift beside a picked-up one).
- Playwright `e2e/home-picked-up-shift.spec.ts` (chromium, local): an
  Evening Shift kept, a Day Shift picked up and approved through the real SQL
  functions; Home tags the Day Shift alone.

## Testing

- Vitest: day outcome, key-first pill pairing, the mobile chip.
- The Playwright spec for step 4.

## Notes for the AI

- No migration. Work in a worktree off `origin/dev`.
- Keyless data (anything without keys) must keep pairing exactly as before.
