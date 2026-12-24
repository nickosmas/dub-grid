# Fix: Sheets stop at their content with the keyboard up, and their fields sit in outlined cards

**Type:** Fix
**Status:** verified

## Problem

Seen by the owner on the Move to a new email sheet (2026-12-24):

1. With the keyboard up, a sheet scrolled on past its buttons into a blank
   screen. The system ends the sheet's page above the keyboard, and the list
   then added the keyboard's height again as an inset
   (`automaticallyAdjustKeyboardInsets`). Every sheet with a field did this.
2. A group of fields in a sheet was a gray block, where every other card in a
   sheet is white with a gray outline.

## Change

- `BottomSheetModal.native.tsx`: no keyboard inset. While the iOS keyboard is
  up the list also stops running on under the home indicator, so a focused
  field low in a long form comes fully into view and the last row ends just
  above the keyboard. The sheet's height doesn't change with the keyboard.
- `ProfilePanel`: a group of fields in a sheet is an outlined white card. A lone
  field keeps its gray fill.
