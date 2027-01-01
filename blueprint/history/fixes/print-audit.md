# Fix: the printed schedule, end to end

**Type:** Fix

**Status:** Complete

**Completed:** 2026-12-31

## What was wrong

- Printing opened a popup, which a browser can block without a word, and
  Ctrl+P or Cmd+P printed the app instead of the schedule.
- The preview wasn't a dialog, had no real pages and overlapped itself on a phone.
- Drafts printed unmarked, Away days printed blank, people were out of the
  grid's order, and a month couldn't be printed.
- Small text shrank until it couldn't be read, and job letters and times were
  faded below AA on their fills.
- The key listed every code rather than those printed, and never explained an
  area's initials. In black and white, schedule notes looked the same.

## What holds now

- The preview is the pages that print. `paginatePrint` breaks them from measured
  heights, repeating an area's heading and never leaving one person or the
  totals alone on a page.
- No text prints under 7 points (`printType`) or under 4.5:1 (`printInkOn`),
  including on colors an organization picked. A label that can't shrink wraps.
- Paper says what the screen would: Draft, the days not published yet, or
  Practice Mode (`printNotices`).
- Choices: view, dates, font size, paper, color and areas. Black and white
  stripes absences and numbers schedule notes.
- The rows are today's grid: certifications as plain text, the mentored M at
  the top right, the Away all period heading, and totals named and tinted the same
  way. The totals come from `sectionTotals.ts`, which the grid uses too.
  A total with a requirement prints as 4/5, since paper has no hover.

## Left out

Avatars aren't printed, to leave the days more room (owner, 2026-12-31).
Open shifts aren't printed. The browser's own File > Print on the Schedule still
prints the app page.

## Follow-up: the browser's own Print

Owner, 2026-12-31: the browser's own Print and Ctrl+P start the same print flow.

- A page can't stop the browser's Print menu, but what it draws on `beforeprint` is what prints. The Schedule draws the preview there (`useBrowserPrint`), with the choices on screen or the last ones made, and leaves it open afterwards.
- The preview's code and logo are fetched two seconds after the schedule loads, since `beforeprint` can't wait for them (`PrintScheduleViewLazy`). Printing sooner than that still prints the app page.
- With a panel open over the grid, the schedule prints and the preview closes again when printing ends.
- Ctrl+P did nothing of its own until the cookie banner was answered, because the banner counted as an open dialog. Only what covers the page counts now (`isPageCovered`).
