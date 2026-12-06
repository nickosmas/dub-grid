# Fix: tab bar items never carry a count badge

**Type:** Fix
**Status:** complete
**Follows:** feature 63d

## Problem

Item 63d put a count of the work waiting on you on the phone's Home tab. The
owner (2026-12-06): no count badges on tab bar items, ever.

## Fix

- The iOS, Android and web tab layouts draw no badge on any tab, and the tab
  bars drop their badge color.
- `useNeedsYouCount`, `getNeedsYouCount` and the `needsYou` query key go:
  only the badge used them. The `/api/mobile/v1/me/needs-you` endpoint and
  its contract stay for app builds already installed.
- Each tab layout test checks that no tab carries a badge.
- The product rules, build plan, and the Alerts and Dashboard help pages
  drop the Home tab count. The web's count beside Dashboard stays.
