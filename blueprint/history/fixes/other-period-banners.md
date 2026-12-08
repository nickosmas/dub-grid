# Fix: Other-period banners group as the grid steps, and staff hear only about days ahead

**Type:** Fix
**Status:** complete (2026-12-07)
**Fixes:** F-257, F-258

## The problem

- With no pay period set, the 2 Weeks "Drafts in other periods" banner
  grouped each draft by its own week, so it listed overlapping ranges
  ("10/25 - 11/7 (16)" beside "11/1 - 11/14 (6)") and a button opened more
  drafts than it named. It also said "pay periods" for an organization with
  none.
- Staff always receive the publishes over the loaded window, so on a first
  visit qa-regular read "Recently published: Your shifts changed in 1 other
  pay period" for a six-week-old publish about days long past, and in Month
  the bar named "1 other month" beside a 2-week range.

## The fix

- `getViewPeriodStart` (`apps/web/src/lib/schedule-view.ts`) gives the grid
  period a day falls in as the arrows step: the pay period when set, else 14
  days from the period on screen. The drafts banner groups by it, the
  publishes banner's buttons jump with it, and the 2-week noun is "period"
  when no pay period is set.
- For anyone who doesn't edit or publish, both Recently published bars count
  only their own changed days from the organization's today on (item 62: a
  change is news from today on), and the other-periods bar groups those days
  by the view's own periods. Editors keep one group per published period.
- Draft and Publish docs say staff hear about days from today on.

## Verify

- `schedule-view.test.ts`: 14-day steps from the period on screen, the pay
  period when set, week and month otherwise.
- `publish-notice.test.ts`: days before today are left out; staff's days
  group by the view's periods.
