# Fix: Home's empty week says it once, in the week's own tense

**Type:** Fix
**Status:** complete

On Home, a week with no shifts said "Nothing scheduled" twice: in the line
under the hours and in the empty card below it. Every week, past or later,
also read "Nothing scheduled for you this week ... once they're published",
which is wrong for a week that has passed or hasn't come (owner, 2026-12-01).

### Done when

- [x] An empty week's line under the hours shows only its dates ("NOV 8 - 14").
- [x] A past week with no shifts reads "You had no shifts that week", with no
      publish line; a past week that had shifts reads "That week is done" and
      checks off every day.
- [x] A later week reads "Nothing scheduled for you yet" and "Your shifts for
      that week show here once they're published."
- [x] This week keeps "Nothing scheduled for you this week" and "Nothing more
      this week".
- [x] `me-week-empty.test.ts` and `home-glass-header.test.ts` cover each case.
