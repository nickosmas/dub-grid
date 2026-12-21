# Fix: Approve and Reject on the phone show their optional note, and answers aren't red

**Type:** Fix
**Status:** complete
**Follows:** Request notes, managers only (owner, 2026-11-14)

## Problem

The owner asked for an optional comment on mobile approvals and rejections,
as on the web. The phone already had one, but nobody could tell: a multiline
field shows its placeholder in place of its label, and the placeholder read
"Anything they should know", saying neither who reads it nor that it's
optional. The web's reads "Note to Jennifer and Martha? (Optional)".

The same sheet confirmed Reject in solid red, as did Decline and a manager's
Cancel request. Answering a request is not destructive (coding standards,
owner 2026-11-07), and the web paints none of them red.

## Fix

- The note field's placeholder and label use the web's words: "Note to
  {the people on the request}? (Optional)".
- Decline, Reject and Cancel request confirm with the normal filled button.
- On the web, Home's Needs you card answered through a dialog with no note.
  Its Approve and Decline dialogs now take the same optional note as the
  requests board and the shift panel.

## Verified

- `TeamNeedsYouCard.test.tsx`: a typed note goes with Decline, trimmed, and
  Approve with nothing typed sends no note.

- `RequestsScreen.test.tsx` finds the note by its new name and sends it with
  the decision.
- On the iPhone Duo simulator, Reject opens a sheet with a blue Reject and
  "Note to Jennifer and Martha? (Optional)".
