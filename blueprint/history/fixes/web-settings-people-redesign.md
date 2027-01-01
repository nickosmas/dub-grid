# Fix: Settings lists and People pages, redesigned

**Type:** Fix

**Status:** Complete

**Completed:** 2027-01-01

## What was wrong

- Each settings list edited a different way: one Edit for the whole page, a
  Save a section, or fields always open.
- The cards over People counted things without leading anywhere, and a person's
  page had none.
- Seven faults: singular labels lost only their "s" ("Specialtie"), a black
  Schedule Display card in dark, messages that ignored renamed labels or called
  every display change "Display mode updated", archive popups with no icon,
  labels not tied to their fields, and an activity line that read "Changed what
  can do".

## What holds now

- Roles, Certifications, Departments, Jobs, Absence Types and Schedule Notes
  share `EditableList`: a row shows its values, opens its own editor and saves
  alone. Coverage is a table with a job a row and a shift a column. Schedule
  Rules is two groups. Coverage and the person page save with one bar.
- `SelectableTag` is the one pill for choosing wings, roles and departments.
- People has the tabs On the schedule and Administrative teams, with cards whose
  counts filter and whose names open a person. `directory-stats.ts` and
  `person-stat-cards.ts` compute the figures.
- Access role holds the account state and the joined date, so Account and Date
  joined have no columns of their own.
- Add staff takes one person at a time, copies the last person's wings and
  certification, and invites from the same popup.
- `singularLabel` in `@dubgrid/domain` is the only way a label is made singular.

## Left out

Subscription, Labels, Organization Details, Delete Organization, Shifts and
Recurring schedules keep their screens. Rows in Administrative teams can't be
ticked, since bulk actions work only on staff records.
