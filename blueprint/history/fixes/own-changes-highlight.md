# Fix: Show changes marks only a regular user's own shifts

**Type:** Fix
**Status:** complete

## Problem

On the web schedule, someone who can't edit or publish sees the Recently
published bar only when their own shifts changed, and it names only their
days. Its **Show changes** button then marked every changed cell in the
period, everyone's, including the open shift an approved call-off left. The
owner (2026-12-06): for regular users it highlights theirs alone.

## Fix

- `onlyOwnPublishChanges` (`lib/publish-notice.ts`) keeps each publish but
  only the viewer's own cell and note changes. The schedule page builds the
  highlight maps from it for anyone who doesn't edit or publish; editors and
  publishers keep the whole organization's.
- The open-shift mark from an approved call-off shows only to editors and
  publishers.
- The bar, its counts and the hover card's publish date and author are
  unchanged. The Publishing page says so.

## Verified

- Unit tests for `onlyOwnPublishChanges`.
- Locally: after publishes changing a seeded staff member's shift and another
  person's on the same day, the staff member's Show changes marked only their
  own shift.
