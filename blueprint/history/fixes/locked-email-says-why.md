# Fix: A joined person's locked email says why when it's opened

**Type:** Fix
**Status:** verified

## Problem

The person editor, on the phone and the web, always showed a note under a
joined person's email: "They sign in with this email, so they'll need to change
it from their profile." People have only one email, so naming it as the one they
sign in with explained nothing, and the way to help someone who lost it was a
link under the note.

## Change

- The email is gray with a lock and no note. Opening it says "Only users can
  change their own email" and, to someone who may move them, "If Margaret has
  lost access to this email, you can help move them to a new one."
- **Move to a new email** grows the same sheet or dialog into the move: From
  and To, then what happens in three steps (the old email stops working, an
  invite goes to the new one, everything else stays the same).
- Someone who can't move them reads "Ask Margaret to change it on their
  profile."
- The words live in `packages/domain/src/move-email.ts`, shared by both apps.
  The server's refusal matches them. What a move does is unchanged.

Design: https://claude.ai/artifact/FupgLEz4iVzSes3mkvaRT7
