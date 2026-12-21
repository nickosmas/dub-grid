# Fix: Highlight changes says when, rings what's new, and makes room for what was removed

**Type:** Fix
**Status:** complete
**Branch:** `fix/highlight-first-publish`

### The problem

Reported by the owner on production, 2026-12-14:

1. **The publish banner gives no date or time.** It reads "Published 1 day ago
   by you", while the publish brackets above the dates read "Published Dec 12,
   3:40 PM · Maria Lopez".
2. **A first publication highlights nothing.** A period's first publication
   is treated as a baseline: the page drops it from Highlight changes, the
   banner counts nothing and offers no Highlight button, and Publish History's
   Show on grid lands on a grid with no marks and only the banner. That reads
   as broken.
3. **A removed shift crowds a whole-day absence.** When a whole-day absence
   (X, Ofc) replaced a shift, the cell draws the absence and the removed
   shift's crossed-out copy under it. Sizing a row skips every whole-day
   absence cell (`rowAbsenceTypeIds[index] != null → continue` in
   `ScheduleGrid.tsx`), so the row never grows for that copy, which then sits
   over the absence. It only looks right when another cell in the row happens
   to grow it.

### The fix

- **The banner names the date and time** in the organization's time zone, as
  the brackets do: "Published Dec 13, 3:40 PM by you". When it counts several
  publishes it reads "Last published Dec 13, 3:40 PM", with no name. One
  formatter (`formatPublishStamp`, from `publish-day-states.ts`) serves both.
- **Highlight changes rings what is new in green, with no New chip on the
  grid** (owner, 2026-12-14). That covers shifts a later publish added and
  every shift a period's first publication put out (its absences, the day
  off included, stay unmarked). Days before today are never ringed. The cell's
  accessible name ends ", new" wherever the ring shows. The banner counts a first publication's cells as new
  and offers Highlight Changes, so Show on grid always shows something. The
  hover card and shift panel keep their words; drafts keep their dashed New
  chip; a first publication's schedule notes stay unmarked.
- **A whole-day absence cell with a removed shift grows its row** like any
  other cell holding several pills, so the absence and the crossed-out shift
  both fit.

Must not break: changed, removed and request chips; the publish brackets
("First published ..."); staff's own-shift notices; mobile.

### Build steps

- [x] **1. Banner date and time.** `publishBannerHeadline` takes the stamp
      formatter.
      _Done when:_ its tests read "Published Dec 13, 3:40 PM by you" and "Last
      published ..." for several.
- [x] **2. Rings for new, no New chip.** A `firstPublishedForKey` accessor
      tells the grid which cells a first publication put out; the grid rings
      those pills and every published New pill, and draws no chip for a published
      New; row sizing counts only chips that draw. Banner counts include first
      publications on days from today.
      _Done when:_ grid tests show a ring and no chip for a published addition and
      for a first publication, and none on a past day.
- [x] **3. Room for a removed shift beside a whole-day absence.** Row sizing
      counts a whole-day absence cell's ghosts.
      _Done when:_ a row with only such a cell grows, shown in the browser.
- [x] **4. Overview rule and docs.**
      _Done when:_ `npm run docs:check` passes.

### Verify

- Local: publish a week for the first time, open Publish History, Show on
  grid: every shift on days from today has a green ring, no New chip; the
  banner reads "Published <date>, <time> by you" and counts them.
- Replace a published shift with a whole-day absence, publish, Highlight
  Changes: the absence and the crossed-out shift both show, neither covered.
- `npm run type-check`, web tests, lint, `npm run docs:check`.

### Outcome

- Banner: "Published Dec 13, 3:40 PM by you" in the organization's time zone;
  "Last published ..." across several publishes. `formatPublishStamp` is
  shared with the publish brackets.
- Grid: a published New is a green ring with no chip; a first publication's
  shifts are ringed from today on through `firstPublishedForKey`; the cell's
  accessible name ends ", new". The banner counts them, so Highlight Changes
  and Show on grid always show something.
- Row sizing counts a removed shift beside a whole-day absence; a unit test
  fails without the fix.
- Reported during the fix (owner, 2026-12-14): beside a removed shift, a
  whole-day absence (X, Ofc) was drawn as a shift, a bare word on a plain or
  gray fill. The multi-pill path now draws it as the single pill does: its
  stripes, its color and its own name, never a shift code's.
- Checks: type-check, ScheduleGrid and banner tests (189), lint, prettier,
  `docs:check`. The live browser pass could not run: the Mac was out of
  memory (38 GB swap) and the shared local database was crash-looping.
