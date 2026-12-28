# Published schedule notes alert the people they are for

**Type:** Fix

Staff heard nothing about schedule notes: the alert sent when a note was saved
came before the publish and was removed on 2026-12-27, and a publish sent none
(a detail left to the agent in 46e). The owner asked for one (2026-12-28).

- A publish that adds or removes notes on someone's shifts sends them one
  alert, with a push and, if they get schedule emails, an email.
- When their shifts changed too, the notes join that alert.
- A note that left with its shift, followed it to a new one, or was taken off
  and put back is not mentioned.
- Where staff don't see what a shift was, a removed note isn't named.

No migration: a publish already records its note changes.
