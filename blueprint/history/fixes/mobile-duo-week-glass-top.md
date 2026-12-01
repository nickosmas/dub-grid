# Fix: the phone's blue top on the iPhone Duo's Home week

**Type:** Fix
**Status:** complete

On the open iPhone Duo, Home's week takes the phone's blue top in its list
pane, above My schedule | Team (owner, 2026-12-01). Month and Team keep the
split's own header. Design: "Home header redesign" canvas, row 13.

### What changes

- **Week, list pane:** the brand-blue gradient behind the pane, and the
  phone's glass header at its top: today's date, the greeting by name, the
  week by where it lies with the hours in large type, the shift count and
  dates, then My schedule | Team for an admin who has both.
- **Week | Month:** a menu in the bell's place, drawn for the blue (the glass
  button in the dark scheme, so its label is white).
- **Side column:** the bell, the arrows and Today stay there, so the glass
  header leaves them out on the Duo, and the status bar keeps its own style.
- **Right pane:** the shift card and who works with you, on the soft wash,
  now reaching the top of the screen since no header runs above the panes.
- **Unchanged:** Month and Team, with their full-width header; the phone.

## Steps

- [x] 1. `HomeGlassHeader` gains `sideColumn` (no bell, arrows or status-bar
      style) and `corner` (what stands in the bell's place).
- [x] 2. `DropdownPicker` gains `onTint`; `DuoHomeLayout` drops its header
      when given no `title` and exports `HomeSpanMenu`.
- [x] 3. The staff Home and Admin Home put the glass top in the week's list
      pane on the Duo, and keep the header for Month and Team.
- [x] 4. Checked on the Duo simulator in light mode: an empty week (full
      width) and a week with a shift (split).
- [x] 5. Docs: Mobile navigation describes the Duo week's blue top; evidence
      re-recorded for Dashboard, Mobile navigation and Mobile schedule.

## Done when

- The open Duo's Home week shows the blue top in its list pane, with
  Week | Month in the bell's place and My schedule | Team under it.
- Type-check, lint, the mobile tests and the docs check pass.
