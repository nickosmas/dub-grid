# Printing always works, so its switch is gone

**Type:** Fix
**Date:** 2027-01-01

The owner asked for printing solid enough that Gridmaster never needs to turn
it off, and for the Schedule Printing switch to go once it is.

## What could fail, and what happens now

- **The preview's code was a separate download.** It could be late or fail. It
  now ships with the schedule page, and the logo is drawn instead of fetched.
- **One bad record could take the page down.** `PrintBoundary` catches any fault
  in the choices or the pages, reports it to Sentry and prints
  `PrintPlainView`: plain tables with the same shifts. A cell it can't read says
  "See schedule", never nothing.
- **The browser's Print doesn't wait for data.** The page opens on the last
  visit's schedule while it fetches, so an early printout could be old. Each page
  says "May be out of date" until the days printed are loaded and current.
- **Areas chosen last time and renamed since** printed nothing. Every area prints.
- **A shift code holding a slash** printed as two shifts.
- **Nothing tested printing.** `e2e/schedule-print.spec.ts` prints in Chromium,
  Firefox and WebKit on every pull request.

## The switch

`printing` is gone from the platform switches, the outage notice and the client
flags. `/api/feature-flags` still answers `printing: true`, because a tab opened
before this release reads a missing flag as off. A `printing` row left in
`platform_feature_flags` is ignored. If a release ever breaks printing, roll the
release back.
