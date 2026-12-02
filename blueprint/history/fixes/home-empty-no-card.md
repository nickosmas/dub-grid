# Fix: No card on the staff Home when nothing is scheduled

**Type:** Fix
**Status:** verified
**Branch:** `fix/home-empty-no-card`

## Goal

When a staff member has nothing scheduled at all (no shift or absence in the
period and nothing coming up), the Home shows only the empty state, filling the
page, without the blue card (owner, 2026-12-01). Follows 61a.

## In scope

- `UserDashboard` renders the empty state alone, stretched to the page's
  height, when it has no schedule items, instead of the card beside it.
- The empty state fills the height on desktop and at narrow widths.
- The test for a brand-new published week asserts the card is absent.
- `docs/features/dashboard.mdx` says the card is hidden when nothing is
  scheduled.

## Out of scope

- The wording of the empty state.
- Managers' Home.

## Build steps

- [x] **Step 1 - Empty state alone, full height** - when `hasScheduleItems` is
      false, return only `ScheduleEmptyState`, growing to fill the page.
      _Done when:_ the UserDashboard test for an empty week finds no
      `home-side-card` and the empty state is present; type-check, lint and
      the dashboard tests pass; docs check passes.

## Testing

- `npx vitest run src/components/dashboard` (web), `npm run type-check`,
  `npm run lint`, `npm run docs:check`.

## Notes for the AI

- "Nothing scheduled at all" is the existing `hasScheduleItems`: nothing in the
  period and nothing from today on. Someone browsing an empty past week who has
  shifts ahead still sees the card.
