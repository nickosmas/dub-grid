# Fix: shift detail shows the countdown and progress

**Type:** Fix
**Status:** complete

The shift detail card reads like Home's shift card (#798), but it left out
the card's countdown ("Starts in 2h"), the time left ("4h 10m left") and the
progress bar while the shift runs. It now draws the same row, one component
shared by both cards (owner, 2026-12-01).

### Done when

- [x] Shift detail shows the time with its countdown or time left, and the progress bar while the shift runs, as Home's card does.
- [x] Type-check, lint and the schedule tests pass.
