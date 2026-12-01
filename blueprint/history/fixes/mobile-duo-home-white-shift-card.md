# Fix: the white shift card on the iPhone Duo's Home

**Type:** Fix
**Status:** complete

The phone Home's new pieces come to the open iPhone Duo, keeping its own
header (owner, 2026-12-01). The header (the week or month title with its
dates and hours, My schedule | Team, the Week | Month menu, and the bell and
arrows in the side column) stays as it is in every view, and Month stays the
full-page calendar. Everything new on the phone that sits below the header is
the white shift card, so that is what changes.

### What changes

- **Day pane:** each shift on the picked day is the white card with dark
  text (the dark surface in dark mode) instead of the blue gradient card.
- **Empty week and the admin's My schedule:** the card, where the open Duo
  shows it, is the same white card.
- **Unchanged:** the header, the page wash behind it, the week list, Month,
  and the Team view's cards. The blue glass header stays phone only.

## Steps

- [x] 1. `MeHeroCard` takes `surface` on every Home: the phone, the open
      Duo's day pane, and the open Duo's empty week.
- [x] 2. Checked on the Duo simulator in light mode on a week with a shift.
      Dark mode uses the same surface styles checked on the phone.
- [x] 3. Docs: the Dashboard, Mobile navigation and Mobile schedule pages
      still read true ("your shift card, as Home shows it"); evidence
      re-recorded.

## Done when

- The open Duo's day pane shows the white shift card, with its header as
  before.
- Type-check, lint, the mobile tests and the docs check pass.
