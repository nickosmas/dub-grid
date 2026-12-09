# Fix: Activity log entries read as what happened, on every audit log page

**Type:** Fix
**Status:** complete
**Design:** "Activity Log redesign" canvas, https://claude.ai/artifact/W8wbzAuyqUHztTL8gerass
(owner-approved 2026-12-09: table, popups, phone, staff Activity tab, Gridmaster audit log)

## Pages in scope

All four share `ActivityTable` and `ActivityItemDialog`
(`apps/web/src/components/activity/`), so each change below reaches all of them:

| Page                             | Component                                                            | Rows come from                                                 |
| -------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------- |
| Settings › Activity Log          | `components/settings/ActivityLog.tsx`                                | `app/api/gridmaster/audit-log/full/route.ts` (org-scoped)      |
| Staff page › Activity tab        | `staff-detail/tabs/ActivityTab.tsx` → `PersonActivityTimeline`       | `fetchEmployeeActivity` in `app/api/employees/manage/route.ts` |
| Gridmaster › Audit log           | `components/gridmaster/AuditLogView.tsx`                             | the same full route, platform-wide                             |
| Gridmaster › person History card | `gridmaster/person/PersonHistoryCard.tsx` → `PersonActivityTimeline` | as the staff tab                                               |

Web only; the app has no activity log.

## The problem

**The popup**

- A replaced shift is logged as `shift.deleted` and then `shift.updated` with
  `before: null`, so one edit reads as "Removed a shift" plus "Changed a shift"
  with a New card. The group's tally says 0 added, 2 changed, 2 removed for
  what was 2 changed days. The label comes from the action name, not from what
  the day was and became; deleting a day with two shifts reads "Removed a shift".
- A group's people list scrolls inside a modal that also scrolls. On a phone, a
  floating scroll button covers the shift text. One person still opens
  collapsed, only one person can be open at a time, and members are listed
  newest first, one event at a time, so the same day appears twice.
- "By" and "Affected" boxes fill the top. Affected falls back to a resource
  type ("Schedule", "Schedule note", "Calm Haven"); By says You while Affected
  names you. A run inside one minute reads "5:43 PM PST to 5:43 PM".
- 97 of 149 registry actions have no `details` spec and fall through to
  `flattenDetails`: `Changed: expiresAt`, `Changed: Planned Status`,
  `Day Of Week: 5`, `Jobs: 1 · Mode: Only`, `Generated Count: 1`, End date
  listed before Start date, no-op diffs ("Previous end: Oct 12 → New end:
  Oct 12"), "Coverage Rules: Updated", an invitation expiry moving 1:33 → 1:34.
- Headlines carry raw values ("Stopped viewing the app as another person:
  manual") or "a team member" / "a shift" where the name is known, and
  "Discarded their own unsaved changes" beside By: You.
- A publish shows only counts ("Removed shifts: 2"): not who or which days.
- Shift text repeats a job named like its shift ("Night Shift · Night Shift"),
  joins two shifts into one "+" line, and older rows read "Shift: Working,
  2 assignments".
- An event with nothing to show draws an empty "No additional details" box.

**The table**

- The Affected column is mostly a resource type, and on wide screens By and
  Affected sit far right of a mostly empty middle.
- Every row repeats its category above the headline beside the same icon.
- At phone width the Time column keeps about a third of the row, leaving the
  text about 110px; emails break mid-word, and four stat cards push the log
  below the fold.
- Automatic updates flood the log (18 email-sync rows today, alternating two
  actions so they never group) with no way to hide them.
- Note rows don't say which note or whose shift; a move reads backwards
  ("Day Shift → Off (all day)"); the year repeats under a dated heading.
- The staff Activity tab gets no Before and After at all: its route never
  attaches `shiftChange`.

## The fix

What the canvas shows, as rules:

- **One sentence per event that names its subject.** "Changed **Nico
  Kosmas**'s shifts on Dec 7 and Dec 9", "Added a Reading note to Nico
  Kosmas's Day Shift on Dec 7". On a person's own page their name is left out
  ("Changed shifts on Dec 7"). The viewer is "you"/"your". Dates inside a
  heading's week drop the year. No category label above the headline; the
  icon carries the category.
- **A schedule change is a day.** A run's rows for one cell (`emp:date`) merge
  into one day: the earliest recorded Before, the latest After. Added, Changed
  or Removed comes from those two sides, never the action name; a day that nets
  back to where it started drops out. Tallies count merged days and show only
  non-zero counts.
- **Before and After highlight what changed.** Each day uses `ShiftChangeCard`:
  changed fields marked on both sides, Shift 1 / Shift 2 on multi-shift days,
  hours per side, "No shift" on an empty side, a day that had nothing shown as
  one New side, a row saved before Before was recorded saying so. The After
  mark's fill rises from `brand-bg` to a fill that clears the 1.1:1 / 1.2:1
  visibility rule in both themes; this changes the card everywhere it is used
  (alerts, What changed), which is intended.
- **The table:** Time | Activity | By (Gridmaster adds Organization and a High
  risk tag); no Affected column. Under the headline, one compact line: the
  changed field `before → after` with After highlighted, or a short fact
  ("In the draft until the next publish", "Settings › Schedule Display").
  Under 720px the time and By fold into a meta line under the headline. The
  four stat cards become one summary line. A "Show automatic updates" checkbox
  (on by default) hides system rows, and a system actor's run groups across
  the actions of one category so alternating sync rows read as one entry.
- **The popup:** icon, headline, one meta line (organization on Gridmaster,
  time or a range given once, By), a one-line summary, then the content. No By
  or Affected boxes, no zero tallies, no empty-details box. One person: days
  listed directly. Several people: a section each, days in date order, all in
  the modal's one scroll (no inner `max-height`, no accordion).
- **Settings, status, access and billing** read as a Setting | Before | After
  table with the section named ("Settings › Schedule Display"); reasons and
  other facts as label/value rows.
- **A publish lists each person's changed days** as Before and After, from the
  publish's recorded changes, plus the notes it added.

Must not break: audit rows themselves (no rewrite of stored history), the
category filters and search (`matchesActivitySearch` must still match on the
new wording), pagination that never splits a run (`collectGroupedPage`),
Settings › Display hiding (never applies here: the log is for editors), and
the organization-zone timestamps.

## Build steps

- [x] **1. Prototype** - the canvas above, approved 2026-12-09. Done when: it
      is linked here (done).
- [x] **2. Days, not events** - in `lib/audit/shift-changes.ts`, merge a group's
      schedule-cell rows per `emp:date` server-side (where resolvers are loaded)
      into `days: { date, change }[]` on the group; kind from the two sides; drop
      net-zero days; `summarizeActivityGroup` counts merged days. The person route
      calls `withShiftChanges` too. Done when: unit tests cover delete+update →
      Changed, a vacation replaced by two shifts → one Changed day, add then
      remove → dropped, and the 2026-12-09 9:24 AM run reads 2 changed in the full route.
- [x] **3. Headlines name the subject** - registry `headline`s use
      `ctx.targetLabel`, a `subjectIsPage` context drops the person's own name,
      the viewer reads "you", in-week dates drop the year, and raw reason codes
      become words. Done when: registry tests pin each schedule, note, people and
      impersonation headline in both page modes.
- [x] **4. Details for people, access and invitations** - a `details` spec for
      every `employee.*`, `user.*`, `invitation.*`, `role.*` and access action
      missing one: labeled Before/After fields, no raw keys, ids, no-op diffs or
      bare counts. Done when: a registry test fails any action in these
      categories without a spec, and fixture rows from the local log render no
      camelCase or snake_case label.
- [x] **5. Details for everything else** - the same for schedule notes,
      recurring and series, coverage, jobs and preferences, organization settings
      (each setting by its Settings name and section), billing, data, platform and
      impersonation. Done when: that test covers every registry action.
- [x] **6. Publish lists its days** - the publish entry loads its per-person,
      per-day changes (`schedule_publish_changes` through `publish_history`) and
      the notes it added; the publish records its `publish_history` id in the log
      row from now on (a forward migration if the row is written in SQL), and
      older rows match by organization, period and time. Done when: the
      2026-12-09 9:33 AM publish shows Carol Henderson's Dec 10 and Dec 11 as
      Removed with both shifts.
- [x] **7. The popup** - `ActivityLogParts.tsx` rebuilt to the canvas: header
      and meta line, summary, per-day `ShiftChangeCard`s, field tables, facts, one
      scroll; the stronger After highlight in `ShiftChangeCard`. Done when: each
      canvas popup (draft run, publish, setting, note, automatic run, person and
      Gridmaster variants) matches in the browser at desktop and 375px, light and
      dark.
- [x] **8. The table** - `ActivityTable.tsx` to the canvas on all four pages:
      columns, compact change line, phone fold, summary line in place of
      `ActivityPeriodStats`, the automatic-updates checkbox, system runs grouped.
      Done when: each page matches its canvas artboard at desktop and 375px, and
      `ActivityTable.test.tsx` / `ActivityLog.test.tsx` cover the new columns,
      toggle and grouping.
- [x] **9. Rules and docs** - the overview's product rules gain the activity
      log rules above, and the public Activity Log docs page and the documentation
      inventory follow (`npm run docs:check`). Done when: docs checks pass.

## Verify

- Local, signed in as `qa-super-admin@dubgrid.test` in Calm Haven:
  - Settings › Activity Log: the Dec 9, 9:24 AM run reads "Changed Carol
    Henderson's shifts on Dec 10 and Dec 11", 2 changed; its popup shows two
    days with highlighted fields and no inner scroll.
  - The Dec 9, 9:33 AM publish lists Carol Henderson's two removed days.
  - Unticking "Show automatic updates" hides the email-sync run.
  - At 375px the rows use the full width with time under the headline.
- A staff page's Activity tab shows Before and After without the person's name.
- Gridmaster › Audit log shows Organization and High risk, and its popups lead
  with the organization.
- `npm run type-check`, `npm run test:web`, `npm run lint`, `npm run docs:check`.
