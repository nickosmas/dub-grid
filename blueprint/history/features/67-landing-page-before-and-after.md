# Feature: A landing page that shows before and after

**From build-plan:** feature 67
**Status:** complete

## Goal

The landing page said what DubGrid does with small hand-drawn illustrations.
It now opens on the reader's own problem, a facility's spreadsheet, wiped away
to show the same two weeks in DubGrid, and every screen on it is the app's own.

## Owner decisions (2026-12-22)

- Direction B, "Before and after", of three prototypes, refined on its canvas
  and built as it stood there.
- Pictures match the app's components exactly. Nothing is drawn by hand except
  the spreadsheet.
- The hero keeps the earlier page's navy to blue to pale wash and its centered
  arrangement. Sign in is a real button.
- It's fine to start from a blank grid and let Auto-build fill it; the page
  says so without saying how Auto-build decides.

## Where it lives

- `apps/web/src/app/page.tsx`: the page, a server component. Only the session
  redirect, the slider, the demos and the footer run in the browser.
- `apps/web/src/components/landing/captures`: the screens, captured from the
  real web and mobile components in both themes and written out as markup. Its
  README says how the files fit together.
- `landing-demo-state.ts`: what a press in a captured screen changes.

## Kept from the earlier page

The whole page in the first response for signed-out visitors, the redirect for
signed-in ones,
`?signin=1`, the theme button, the Gridmaster link on the footer logo, Status
and Cookie preferences. The phone menu went: its two actions, Sign in and the
theme button, now sit in the header itself.
