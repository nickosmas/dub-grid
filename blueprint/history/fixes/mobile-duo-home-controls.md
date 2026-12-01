# Fix: one switch style and one of each control on the iPhone Duo's Home

**Type:** Fix
**Status:** complete

Follow-up to the open iPhone Duo's blue Home (owner, 2026-12-01). Design:
"Home header redesign" canvas, row 13.

### What changes

- **My schedule | Team:** DubGrid's own segmented control in every view on
  the open Duo: frosted on the blue in Week and Team, the gray track in
  Month. iOS's segmented control can't be restyled to match, so it no
  longer appears there. Week | Month stays the menu.
- **Closed Duo Home:** the arrows and Today stand only in the side column,
  not under the hours, and the alerts bell stays only on the page beside
  the greeting. Open, the bell stays in the side column, since that header
  has no bell.
- **Bell on the blue:** Liquid Glass in the dark scheme, as the Week | Month
  menu, so the white glyph doesn't wash out.

### Tried and dropped

- iOS's segmented control on the blue (too little contrast).
- Section titles inside their cards (owner: keep them above).
- A muted, then a paler gradient (owner: keep the original).

### Done when

- [x] Week, Team and Month on the open Duo show the same My schedule | Team control.
- [x] The closed Duo's Home shows one bell (on the page) and one set of arrows (in the side column).
- [x] Type-check, lint and the touched tests pass; docs check passes.
