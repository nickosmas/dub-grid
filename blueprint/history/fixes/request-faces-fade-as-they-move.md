# Fix: the faces on a request's card fade as they move

**Type:** Fix
**Shipped:** 2026-12-21

## Problem

Opening the list of who else works that day, the faces vanished in the first
third of the move and only then did the line beside them slide over.

## What shipped

- The faces fold onto each other toward the left and fade little by little for
  as long as they move. The line follows at the same pace, so its words never
  touch a face. Closing plays it backwards (`faces-give-way.ts`).
- `AvatarStack` takes an optional `fold`, so the motion lives in the one
  component that draws stacked faces.
