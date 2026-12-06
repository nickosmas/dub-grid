# Feature: Schedule changes are news

**From build-plan:** feature 62
**Status:** verified

**Type:** Feature
**Branch:** `feature/62-schedule-change-news`
**Design:** "Schedule changes, from first principles" canvas (owner, 2026-12-05):
https://claude.ai/artifact/GMJKcEz21t25Psnxq9HcDV

### Why

A changed shift wears a colored tag on every screen until the next publish,
beside a status pill and a job pill, so the one thing that matters looks like
everything else. A change is news: tell the person once, show exactly what
moved, then go quiet.

### Rules (owner, 2026-12-05)

1. A card says one thing about time: **Upcoming** (your next shift) or **On
   duty**. Scheduled goes. Change never shares that line.
2. After a publish that changed your own shifts from today on, Home opens with
   one line, "Your schedule changed", with how many shifts and who published
   when. It opens **What changed**, one summary for every change since you
   last looked: a changed shift lists each field that moved with "Was …"
   under it, a new one reads Added, a removed one reads Removed with its time
   struck through. Opening it marks it seen and the line goes, on phone and
   web alike.
3. The shift itself says what it was, right under what it is now ("Was 3:00 PM
   - 11:00 PM", "Was Caregiver"). No button to find it. Its footer reads
     "Changed Dec 4 at 5:44 PM by you" (the publisher left out when Settings >
     Display hides it).
4. Cards, lists and the schedule carry no change tags. The What changed button,
   the change pills and the stack icon go. The job keeps its own pill.
5. A removed shift is told in the summary, never shown as a card.
6. A period's first publication is the starting point, never a change
   (fix/what-changed-baseline). The organization's Display setting still
   hides what each shift was from staff; the summary then says only what
   happened (Changed, Added, Removed).
7. Highlight changes on the web grid stays: it is the editors' tool.

### Data

- Migration `156_schedule_change_views.sql`: `schedule_change_views (org_id,
user_id, seen_at)`, one row per person per organization, RLS on with no
  policies (route handlers write it with the service client, through the
  effective organization, so Test Sandbox works). A missing row reads as
  "seen now" on first read, so nobody opens the app to old news.
- A schedule entry's `change` gains `publishedAt` (when its newest change was
  published) and `fields` (what each changed field was, for a one-shift day).

### Steps

- [x] 1. **Fields and summary (shared)** - `describeShiftChangeFields` in
      schedule-core (shift, job, time, focus area, with a whole-shift "Was"
      for anything else), and `selectScheduleChangesSince` (entries changed
      since a time, from today on, first publications left out). Unit tests.
- [x] 2. **Server** - migration 156 and its checksum; entry `change.publishedAt`
      and `change.fields`; GET and POST for the mobile API
      (`/api/mobile/v1/me/schedule-changes`) and the web
      (`/api/schedule/changes`), the summary and marking it seen. Route tests.
- [x] 3. **Phone** - Home line, What changed sheet (marks seen), Shift detail
      "Was" lines and footer; change pills, Scheduled, the What changed button
      and the stack icon go. Tests.
- [x] 4. **Web** - Home line, What changed dialog, the shift card's "Was" lines
      and footer; Home's Changed and New tags and the Before popup go. Tests.
- [x] 5. **Docs** - public pages and evidence fingerprints.

### Done when

- A publish that changes my shift shows the line on phone and web Home; opening
  What changed on either clears it on both.
- What changed and Shift detail say exactly what each field was.
- No change pill or Scheduled status appears anywhere.
- Type-check, lint, unit tests and docs:check pass.

### Release

Migration 156 must be applied to production before the web release (stop and
report before merging the release PR).
