## Schedule change tags read the same on every surface

**Type:** Fix

**Status:** complete (2026-12-08)

**Design:** the "Schedule change tags" canvas
(https://claude.ai/artifact/VU5g7UPzNzsKy7BKcHrpBp), boards "Every change,
every surface" (38 cases) and "Tags, Was, and Before and After". Approved by
the owner on 2026-12-08 ("Approved, build it").

### The problem

The grid, the hover card and the shift panel each work out a cell's change
tags in their own code, so the same shift reads differently depending on
where you look:

- **Three resolvers.** The grid builds draft and publish descriptors inline
  (`ScheduleGrid.tsx` around 3203-3380). The panel calls
  `resolvePillChangeBadges` (`ShiftEditPanel.tsx` around 880-960). The hover
  card shows no tags at all, only one day-level `ShiftChangeWas`.
- **Different words.** The grid shows `label` ("New", "Changed", "Removed").
  The panel shows `badge.text`: "Edited", "Time", "+ Time", "− Time",
  "+ Mentored", "− Mentored".
- **Tags on the wrong shift.**
  - A removed shift tags the surviving shift "Changed" (the cell-level
    summary in `buildShiftDiffDescriptors`).
  - An approval's chip is one per day (`approvedDayOutcome`), not on the
    shift the request moved.
- **Pairing guesses.** `pairSingle` in `schedule-core/shift-change.ts` pairs
  one shift with one shift whatever their lasting keys say. Day Shift
  (key A) replaced by Evening Shift (key B) reads as "Was Day Shift" instead
  of one removed and one new. A shift replaced by a whole-day absence reads
  as one change.
- **One Was per day.**
  - The hover card and panel show one "Was" box for the whole day, even with
    several shifts.
  - An added shift gets a day-level Was.
  - A Changed chip sits on the shift as it is now, so it reads as if that
    shift was the one changed.

### The fix

**One shared resolver.** `resolveShiftChangeTags` in a new
`apps/web/src/lib/shift-change-tags.ts` gives every shift its tag. The grid,
hover card and panel only draw what it returns.

**The rules (from the canvas):**

- **Seven words:** New, Changed, Removed, Picked up, Swapped, Given away,
  Called off. "Changed" replaces Edited, Time, + Time, − Time, + Mentored
  and − Mentored; the specifics stay in the detail.
- **Published vs draft.** A published change gets a filled chip and a solid
  ring. A draft gets an outlined chip and a dashed ring. In the shift panel a
  draft on a day that had nothing carries no chip (owner, 2026-12-08); the
  grid and hover card keep New.
- **Paired by lasting key.** A tag belongs to the shift it changed, paired by
  its shift key. Two different keys are two shifts, never one edited.
- **Removed shifts.** A removed shift is drawn where it was, crossed out,
  with Removed. The shift beside it is never tagged for it.
- **Whole-day absence.** One replacing a shift is two things: the shift
  Removed and the absence New, and the same in reverse.
- **Requests.** A request's word sits on the shift it moved, never on the
  day.
- **Which change shows.** The draft outranks a published change on the same
  shift. Days before today keep no New. A period's first publication tags
  nothing.
- **Hover card and panel.** Where a line under the shift already says what
  happened, the shift has no chip and no ring. That line is a request banner
  (Picked up, Swapped, Given away, Called off) or a "Changed from" box (for
  Changed). New, and Removed on a crossed-out shift, keep their chips. The
  grid keeps every chip.
- **Changed from box.** Each changed shift gets its own box under it, headed
  "Changed from", replacing the day-level "Was". The changed parts are marked
  gray in the box and blue on the shift. A draft change gets a dashed box.
  There is never a Was on New, Removed or a request result.
- **Before and After** (What changed, alerts, email): items that arrived or
  left carry the grid's chip and colors (New, Removed, or the request's
  word) instead of Added and Removed in blue and gray. A Changed item keeps
  its marked parts.

**It must not break:**

- Highlight changes stays editors-only.
- Item 46f hidden details: staff who may not see details get only New,
  Changed or Removed, with no Changed from box.
- Past-day corrections keep their Corrected mark.
- What a request did keeps its item 65 banner.
- Mobile and web Home show no tags (item 62).

### Build steps

- [x] **1. Pairing and words in the shared engine.**
  - `pairSingle` honours lasting keys. A shift and a whole-day absence on
    opposite sides read as removed plus added.
  - `buildShiftDiffDescriptors` stops making a cell-level summary and returns
    each removed before-item instead.
  - Every badge's text is one of the seven words.
  - Tests in `shift-change.test.ts` and `shift-diff-badges.test.ts`.
  - **Done when** Day (key A) to Evening (key B) is removed plus added, Day
    to Vacation is removed plus added, and a removed second shift leaves the
    survivor untagged.
- [x] **2. `resolveShiftChangeTags`.**
  - **Input:** the draft and published sides, the highlighted publish change
    (merged the way the grid's `publishChangesMap` merges it), each shift's
    request result, past day, and hidden details.
  - **Output:** per shift, its word, source (draft or publish), ring and
    paired before-item; plus the removed ghosts.
  - Unit tests cover the canvas cases.
  - **Done when** the tests reproduce the canvas's tags for each case group.
- [x] **3. The grid draws the resolver.**
  - Replace the grid's inline descriptors and its per-day approval chip.
  - Draw a crossed-out ghost pill for a removed shift.
  - Draw a draft New with the outlined chip; the panel skips it on a day that had nothing.
  - **Done when** the grid shows one word per shift from the resolver, and a
    removed shift shows as a ghost rather than a tag on its neighbour.
- [x] **4. Hover card and panel.**
  - Both draw the resolver's tags, with the chip rule above.
  - Each shift gets its own "Changed from" box, replacing the day-level Was.
  - The panel takes the same merged publish change as the grid.
  - **Done when**:
    - a changed shift shows no chip, with a Changed from box under it;
    - a request result shows its banner and no chip;
    - New and Removed show chips;
    - the grid, hover card and panel agree on every canvas case seeded
      locally.
- [x] **5. Before and After in the grid's words.**
  - `ShiftChangeCard` item tags and the hidden-details card use New,
    Removed and the request words in the grid's colors.
  - **Done when** What changed shows a new item as New in green and a
    removed one as Removed in red.
- [x] **6. Owner rules.**
  - Record the five replaced rules in `project-overview.md`, under Shift
    changes and Changes per shift.
  - Update the docs inventory if `docs:check` asks.

### Verify

- `npm run type-check`, `npm run test:web` and the schedule-core tests pass.
- With the local stack, seed one cell per canvas group: a time change, a
  replaced shift, a removed second shift, a shift to Vacation, a pickup and
  a draft edit. Turn on Highlight changes. The grid chip, the hover card and
  the panel show the same word on the same shift, with Changed from boxes
  where the canvas has them. Capture screenshots.
- What changed on web Home shows New and Removed in the grid's colors.
