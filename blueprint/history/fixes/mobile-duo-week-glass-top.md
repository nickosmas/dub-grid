# Fix: the phone's blue Home on the open iPhone Duo

**Type:** Fix
**Status:** complete

The open iPhone Duo's Home takes the phone's blue styling in Week and Team
(owner, 2026-12-01). Month stays the plain calendar. Design: "Home header
redesign" canvas, row 13.

The first pass put the blue top in the week's list pane only, with
My schedule | Team under it. The owner then asked for the switches at the
header's right, the wash behind both panes, and Team to match, which this
record describes.

### What changes

- **Header:** one header across both panes on the blue wash: today's date
  and the greeting by name on one line on the left, My schedule | Team
  (frosted, as on the phone) and the Week | Month menu (the glass button in
  the dark scheme, so its label is white) on the right.
- **Week:** the week by where it lies, the hours in large type and the shift
  count and dates head the list pane, over the week; the picked day's shift
  card and who works with you sit beside it on the same wash.
- **Team:** the coverage in large type with its open gaps heads the page,
  over its cards.
- **Side column:** the bell, the arrows and Today stay there; the status bar
  turns white while the blue shows.
- **Unchanged:** Month, with its own header on a plain page; the phone.

## Steps

- [x] 1. `HomeGlassHeader` splits into `HomeGlassGreeting` (one line on the
      Duo) and `HomeGlassWeek` (arrows only on the phone), which the phone's
      header composes as before.
- [x] 2. `DuoHomeLayout` takes `greeting` for the blue header, with the
      frosted switch and `HomeSpanMenu` on the tint; `DropdownPicker` gains
      `onTint`.
- [x] 3. The staff Home and Admin Home pass the glass wash, the greeting and
      the week or coverage figure on the Duo, and keep Month as it was.
- [x] 4. Checked on the Duo simulator in light mode: an empty week, a week
      with a shift, and Team.
- [x] 5. Docs: Mobile navigation describes the Duo's blue Home; evidence
      re-recorded for Dashboard, Mobile navigation and Mobile schedule.

## Done when

- Week and Team on the open Duo sit on the blue wash under one header, with
  the switches at its right; Month is unchanged.
- Type-check, lint, the mobile tests and the docs check pass.
