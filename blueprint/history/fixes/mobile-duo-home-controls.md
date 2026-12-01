# Fix: one switch style, one of each control, and ink that follows Home's wash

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

- **Ink that follows the wash:** on Home's blue wash (phone and open Duo,
  light mode), text measures where it sits as the page scrolls and turns
  white over the blue and the theme's ink over the light: the greeting and
  date, the week's label, figure and caption, My schedule | Team's idle
  labels (its track stays frosted), section titles, the Duo day pane's
  titles and empty states (copy and drawings; a drawing turns white only over the deep blue, where its white layer reads). The switch point is where the wash's luminance
  passes 0.6, about halfway down, so everything on the blue top keeps white
  at rest (owner: turning at equal contrast darkened the caption and Team
  too soon). Dark mode's wash stays dark, so nothing changes there.
  The bell and the phone's week arrows follow it too (dark glass and a
  white glyph over the blue, light glass and ink over the light). An empty
  state's drawing, title and body each switch by where they sit, so the
  higher drawing turns first; over the blue the drawing is a strong white
  layer. A card's own surface never changes, so nothing on it follows the
  wash. Text re-measures on scroll, on content size changes and on a new
  window size.

- **Never cut short, never resized:** a stretched segmented control gives
  each segment at least its widest label's width, so no label truncates
  (the Duo header's width is a minimum). Home's greeting, My schedule | Team
  the Week | Month menu and every job pill keep their designed size whatever the system
  text size, as the hours figure and week caption already did.

- **Shift detail reads like Home's shift card:** the same status line
  (On duty, Upcoming, Scheduled, Away, from one shared helper), a title that
  wraps with its Edited pill after it instead of truncating, plain icon rows
  with no visible labels (still read aloud), the same date tile and card
  shape. The date tile is much smaller on both.

- **The open Duo never shows a shift's page:** a shift opened from Home or
  Schedule on the closed Duo steps back as the phone opens, and Home picks
  that shift's day beside the week. One opened from an alert stays.

- **Open Duo Home's seams:** no rule between the panes over the blue wash,
  and partly folded the switches stay over the day pane, lined up with its
  cards, instead of crossing the fold.

- **Symmetry, and tall as a phone:** over Week's day pane the switches span
  exactly the cards' width in the open and partly folded poses, and a
  stretched segmented control's halves stay equal with room just for their
  labels. Held tall, Home is laid out as on a phone (no split), with its
  own bell, arrows and Today, since that pose has no side column.

- **People held tall:** the split stays (owner, 2026-12-01). With no side
  column, Add and Filter lead the list's bar, so the list's title no longer
  settles into that bar under them; it scrolls away with the list.

### Tried and dropped

- iOS's segmented control on the blue (too little contrast).
- Section titles inside their cards (owner: keep them above).
- A muted, then a paler gradient (owner: keep the original).

### Done when

- [x] Week, Team and Month on the open Duo show the same My schedule | Team control.
- [x] The closed Duo's Home shows one bell (on the page) and one set of arrows (in the side column).
- [x] Scrolled onto the pale part, Home's white text turns dark; over the blue, dark titles turn white.
- [x] Type-check, lint and the mobile tests pass; docs check passes.
