# A sheet no longer opens as an empty strip on the open iPhone Duo

**Type:** Fix
**Status:** complete

## Why

On the open Duo, Profile > Appearance sometimes opened as a thin strip with nothing in it. A sheet there opens at a guessed height and then takes the height of its measured parts. Sometimes React Native laid the parts out before iOS had given the sheet a size: at the window's width and with no height, where the title measured 0 and the choices only their padding. The sheet shrank to fit, and nothing inside a strip that short could measure any taller. Any sheet that doesn't scroll could do it.

Held tall, the same sheet was laid out 16 points wider than it is, so its cards nearly touched the right edge.

While looking at this, the owner asked for Profile details' Personal details to be "a white card with box shadows like the rest" instead of a gray block.

## What changed

- `isSheetMeasurement`: on a wide screen, a part measured at the window's own width is skipped, because a form sheet is always narrower than its window. The sheet keeps its opening height until a part is measured inside it.
- Held tall, a sheet takes the inset width the closed Duo's already had.
- On a page, a group of fields (`ProfilePanel`) is a card with a shadow, like the lists around it: your own details, a teammate's edit page, password and two-factor. In a sheet, and for a field on its own, the field fill still draws it. This narrows the 2026-12-21 rule in `coding-standards.md`.

## Checks

- 30 opens in a row on the open Duo, alternating old and new: the old rule left a strip 10 times out of 15, the new one never in 15.
- `sheet-open-size.test.ts` (the skipped measurement) and `ProfilePanel.test.tsx` (a shadow on a page, none in a sheet).
- Profile details and Appearance on the open Duo, partly folded, held tall and closed.
