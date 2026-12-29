# 73j. Time limits on personal details

Shipped 2026-12-29. Migration 204.

- Activity log entries stay for good. The IP address and browser recorded with one
  are removed after 12 months, and a customer's name, email, action and time never.
- Seven years on, who on the DubGrid team did something is removed from log entries,
  impersonations and organization views, with their typed reason, address and
  browser. The entry stays and reads as "DubGrid Support" or the matching team.
  Entries about a teammate lose whom they were about.
- What a team sign-in recorded goes after 12 months. A role record goes 7 years
  after the role ended, once no older entry is left that needs it to tell who was on
  the team.
- `remove_due_personal_details` is the only thing that may change a log entry. The
  periods are fixed inside it, so no caller can shorten them.
  `/api/cron/remove-old-details` calls it daily in batches of 1,000 of each kind.
- `legal_holds` keeps the records of one person or one organization until someone
  ends the hold. Triggers refuse to delete a held account's profile, or a real
  organization a held person appears in; the app checks first and says why.
- Holds need `people.data.manage` and fresh proof. Nobody handles one on themself, and
  one on a teammate takes someone above them. The log doesn't name that teammate.
- Not covered: consent records (`cookie_consents`, `terms_acceptances`), which are
  proof, and customers' own live sessions, whose removal would sign them out.

## Follow-up: messages on a legal hold (2026-12-29, migration 205)

The owner asked that a hold also keep alerts and email records. Both were still
deleted on time during one. Database triggers now copy a covered record to
`legal_hold_records` as it is deleted, whatever deletes it, including a member of
a held organization deleting their own account. The original still goes, since an
old alert left in someone's list would tell them about the hold. Ending the last
hold on a copy deletes it. Email records also name the account they went to, so
changing an email doesn't lose what was sent to the old address.
