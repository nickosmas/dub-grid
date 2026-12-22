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
- On the closed iPhone Duo, the sheet's top bar ran past its right edge and
  cut off Reject. The Duo is wider than the iPad mini, so the sheet was
  treated as a wide one and given no width, and iOS laid its page out at the
  screen's width from the sheet's leading edge. There the page is the
  floating sheet's own width, the screen less 8 points each side.
- The Requests tiles' marks were a check for Needs you and a plus for Open
  shifts, which read as done and add. Each tile now draws the platform's own
  symbol for what it holds (owner, 2026-12-21, direction A): a tray with an
  arrow in, an empty seat, a paper plane and two people on iOS; move to
  inbox, a seat, send and group on Android.
- On the iPhone, a text field sat in a card with the card's shadow, alone (the
  note) or as a group (Change password). A text field never casts a shadow
  (owner, 2026-12-21): both are now the field fill, with dividers that show
  on it. The password page's sign-out warning moved to the text red, which
  reads to AA on the fill.

## Verified

- `TeamNeedsYouCard.test.tsx`: a typed note goes with Decline, trimmed, and
  Approve with nothing typed sends no note.
- `RequestsScreen.test.tsx` finds the note by its new name and sends it with
  the decision.
- On the iPhone Duo simulator, Reject opens a sheet with a blue Reject and
  "Note to Jennifer and Martha? (Optional)".
- On the closed iPhone Duo simulator, the Reject sheet's Close and Reject
  sit the same distance in from the sheet's left and right edges, and its
  title on the sheet's center; Reject had been cut off at the right edge. The
  Requests tiles show the tray and the empty seat.
- The note field and the Change password group draw flat on the gray field
  fill. Every text color clears AA on it in both themes except `danger`
  (3.32:1), which no text in a field group uses now.
