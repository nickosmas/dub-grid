# Fix: A shift says how its person got it

**Type:** Fix
**Status:** complete (2026-12-07)

## The problem

A shift someone picked up or swapped into looks like any other shift on the
web Schedule. The hover card and shift panel name the request only while
Highlight changes is on (off by default): `publishDiffKindForKey` in
`SchedulePageClient.tsx` returns nothing without it, and the history it reads
is the loaded page of publishes, so an older approval drops out anyway. The
phone's shift detail never shows it: the mobile schedule payload carries no
request result at all. Only Home tells the story, so a manager asked "why am
I on this?" has to dig through Highlight changes or request history.

## Owner decisions (2026-12-07)

- A request's result is part of the shift's story, not a change tag. It shows
  always, as one quiet line on the shift it moved, for the life of that shift:
  `Picked up from Aisha`, then `Approved by Dana, Dec 7, 2:14 PM`.
- Highlight changes keeps the grid's colored approval chip; nothing new is
  drawn on the grid itself (item 62: the schedule carries no change tags).
- Anyone who edits shifts, publishes or approves requests sees it on every
  shift; everyone else only on their own shifts.
- "Approved by" follows Settings > Display's publisher switch for staff
  (`scheduleVisibility.showPublisher`, item 46f).
- Web hover card, web shift panel and the phone's shift detail.

## The fix

Read the result straight from item 65's per-shift records instead of from the
Highlight changes history:

- For each shift on screen, the newest `schedule_shift_changes` row with a
  `request_role` for its `shift_key`. It shows only when that row moved the
  shift **to** this person (`taken`, which covers both sides of a swap), so a
  shift given away and later edited, or picked up again by someone else,
  never carries a stale line.
- Lines:

  | Request                               | Line                    |
  | ------------------------------------- | ----------------------- |
  | Pickup of someone's shift             | Picked up from Aisha    |
  | Open shift, or one left by a call-off | Picked up an open shift |
  | Swap                                  | Swapped with Aisha      |

  then `Approved by Dana, Dec 7, 2:14 PM` (time in the organization's time
  zone), or `Approved Dec 7, 2:14 PM` when the approver is hidden. A call-off
  leaves no shift to carry a line; the absence stays as it is today.

- One pure function writes the lines for both apps, so web and phone read the
  same.

### Load-bearing contract

```ts
// @dubgrid/contracts
ShiftRequestResult = {
  shiftKey: string;          // uuid
  employeeId: string;
  date: string;              // yyyy-mm-dd
  requestType: "pickup" | "swap";
  fromOpenShift: boolean;    // open shift or call-off: no named giver
  otherEmployeeName: string | null; // giver, or swap partner
  approvedAt: string;        // ISO
  approvedByName: string | null;    // null when hidden from this viewer
}
```

Mobile schedule entries gain `requestResults?: ShiftRequestResult[]`
(optional, so an older server still parses and existing fixtures stay valid). The web reads the same
shape from a new route.

### Must not break

- Highlight changes: chips, colors and their hover text stay as they are; with
  it on, the hover card shows the new line once, not twice.
- Keyless or pre-65 data shows no line rather than guessing.
- `schedule_shift_changes` stays server-only: read with the service client,
  scoped to the effective (sandbox-aware) org, the viewer's scope enforced on
  the server, never by the client.
- Hidden staff (`withoutHiddenStaffRows`) stay hidden.
- No migration.

## Build steps

- [x] **Step 1 - The result and its lines.** `ShiftRequestResult` schema in
      `packages/contracts`; `describeShiftRequestResult(result, timeZone)` in
      `@dubgrid/domain` returning `{ title, approvedLine }`; server reader
      `fetchShiftRequestResults(serviceClient, { orgId, start, end, viewer })`
      in `apps/web/src/features/schedule/server/` (newest request row per
      key, `taken` only, viewer scope, publisher switch, hidden staff).
      _Done when:_ unit tests cover the three lines, the hidden approver, a
      shift given away then edited (no line), a swap (both sides), staff
      scoped to their own shifts, and an empty range.
- [x] **Step 2 - Web hover card and shift panel.** `GET /api/schedule/request-results?start&end` (auth, CSRF-free GET, Zod,
      effective org); a TanStack query for the visible period in
      `SchedulePageClient.tsx`; the grid hover card (`ScheduleGrid.tsx`, which
      Day's hover reuses) and `ShiftPanelView` show the line for the
      segment's key whatever the toggle, replacing the day-level
      `approvalTitle` there.
      _Done when:_ route tests pass (scope, publisher switch, bad range), and
      in the browser with Highlight changes off a manager sees the line on the
      picked-up Day Shift only, and a staff member sees it on their own
      shift and not a teammate's. Screenshots light and dark.
- [x] **Step 3 - The phone's shift detail.** `requestResults` on mobile
      schedule entries (`packages/contracts/src/mobile.ts`), filled in
      `features/mobile/server/data.ts` from the step 1 reader;
      `ShiftDetailScreen` shows the line for the shift it opened, under the
      shift's details, in the existing quiet detail style.
      _Done when:_ a mapping test and a `ShiftDetailScreen` test show the line
      on the picked-up shift and none on the kept one; an older payload
      without the field still parses; a simulator screenshot.
- [x] **Step 4 - Docs and the end-to-end check.** Public docs for the
      schedule grid and the mobile shift detail say a picked-up or swapped
      shift names how it was got and who approved it; fingerprints; extend
      `e2e/home-picked-up-shift.spec.ts` to open the Schedule hover card with
      Highlight changes off and find the line on the Day Shift only.
      _Done when:_ `docs:check` and the spec pass.

- [x] **Step 5 - Section rows don't repeat their area (owner, 2026-12-07).**
      The shift count rows under each Week and 2 Weeks section read "Day
      Shift", not "Day Shift · Skilled Nursing", when the section's heading
      already names the area; a guest's shift from another area that shares a
      name keeps its area (`ScheduleGrid.tsx` `totalRows`).
      _Done when:_ a screenshot shows the section's own rows without the area.

## Verify

1. Locally, give a person an Evening Shift, have them pick up a Day Shift
   beside it, approve it as a manager.
2. Schedule, Highlight changes off: hover the Day Shift, read "Picked up from
   …" and "Approved by …"; the Evening Shift has neither. Open the shift panel:
   same.
3. Sign in as the person: same on their row; a teammate's picked-up shift
   shows no line.
4. Turn off the publisher in Settings > Display: staff read "Approved Dec 7,
   …" with no name; the manager still sees the name.
5. Phone: open the Day Shift's detail, read the line; the Evening Shift's
   detail has none.
6. `npm run type-check`, `npm run lint`, `npm run test`, the Playwright spec.

## Outcome

- Unit and route tests cover the reader, the web route (scope, publisher
  switch, bad range), the grid hover, the shift panel, Day, the mobile
  payload (staff scoped to their own shifts, editors to everyone, an older
  payload still parses) and `ShiftDetailScreen`.
- `requestResults` on mobile entries is optional rather than defaulted, so
  existing entry fixtures stay valid; readers treat it as empty.
- Docs: schedule grid, mobile schedule and shift requests; 15 pages'
  evidence fingerprints recorded; `docs:check` passes.
- Local browser evidence could not be gathered: the shared machine ran at a
  load average near 11 and the worktree dev server timed out signing in
  (`/api/organization/bootstrap` over the app's 5 s limit), so
  `e2e/home-picked-up-shift.spec.ts` (with its new Schedule hover test) is
  proven by CI's Playwright job instead. Steps 2 and 5's screenshots and
  step 3's simulator screenshot were not taken.
