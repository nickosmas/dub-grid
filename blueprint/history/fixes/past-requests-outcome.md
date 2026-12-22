# Fix: Past requests show who and how it ended, with a switch by outcome

**Type:** Fix
**Status:** complete
**Follows:** Request search (owner, 2026-12-21)

## Problem

On the phone, Past requests read as a column of names and dates with the
outcome in a gray line under each row. The section heading already says when,
so the date at the right repeated it, and finding the declined or cancelled
requests meant reading every row. The owner picked direction 2 of the "Past
requests: 5 looks" boards, faces with the outcome as a pill, with direction
5's filter by outcome.

## Fix

- Each past row leads with the asker's face and shows the outcome as a pill
  in the date's place: Approved in green, Declined, Cancelled and Expired in
  gray. The row loses the state line under its detail.
- An All | Approved | Not approved switch sits under the search. It is the
  native segmented control (SwiftUI on iOS, Material on Android). Five
  outcome segments don't fit a phone, and the pill still names the exact
  outcome.
- The switch shows only when it would split the list (some approved, some
  not), or while a choice other than All is set.
- The history endpoint takes `outcome` (`approved` or `not_approved`) and,
  on a first page, returns `counts` (all and approved) under the same search,
  so the app knows whether to offer the switch.
- A request card with no answers at its foot (a past request, or one you
  can't answer) rests at its header alone on iOS. Without a footer the
  space under the header was laid out with the list of who works the
  shifts, whose first day showed through it; that space is now a foot of its
  own, filled like the sheet, as the answers' bar is.

## Verified

- `RequestsScreen.test.tsx`: past rows show the pill and no date, the switch
  is absent when nothing splits, and Not approved asks for that outcome.
- `packages/data-access/src/mobile.test.ts`, `packages/contracts` and the
  history route test cover the filter, the counts and an unknown outcome.
- On the iPhone Duo simulator, closed: All lists every past request newest
  first, and Not approved keeps only Canceled and Expired rows.
