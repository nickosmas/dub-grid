# 73e. Notes and follow-ups

Shipped 2026-12-28. Migration 199.

- `platform_notes` holds private notes on an organization or a person. Only the
  server reads it. An organization's notes go with it. A person's go when their
  account is deleted, unless a record of it was kept, and then when that record
  is erased (the `forget_platform_notes` triggers).
- Private notes sit on the organization's Overview (on Billing for someone who
  only does billing) and on the person's Overview. `canUseNotes` keeps a note as
  private as the page it is on. Staff with no account have no notes of their own.
- Whoever wrote a note, an Owner or an Administrator may change or delete it, and
  whoever has the follow-up may change it. Anyone who can read one may mark it done.
- A follow-up needs a person and a date. Only someone who can open the page can be
  chosen. "Your follow-ups" on Home lists them by date. When someone leaves the
  team or loses the role, Owners and Administrators get theirs.
- The activity log records that a note was added, changed, finished or deleted,
  never its words, because the log can't be erased.
- A copy of someone's data includes the notes on them.
